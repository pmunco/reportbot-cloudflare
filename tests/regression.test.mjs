import { readFile } from 'node:fs/promises';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import * as ai from '../src/ai.js';
import * as db from '../src/db.js';
import * as seats from '../src/seats.js';
import { ensureSchema } from '../src/schema.js';
import * as logic from '../src/logic.js';
import { getMainMenuVisibility } from '../src/private.js';
import { APP_VERSION, RELEASE_NOTES, announcementVersion, withVersionFooter } from '../src/release.js';
import { buildDailyStatusText, refreshDailyStatus, postDailyReports } from '../src/status.js';
import {
  normalizeWordSelectionInput, toggleSuggestedWord, toggleAllSuggestedWords, addCustomReportWords,
  normalizeTranslationLanguage, extractTranslationSource, registerLearning, closeDueReportComprehensionQuizzes,
} from '../src/learning.js';
import { cleanupChatMessages, cleanupDueMessages } from '../src/message-cleanup.js';
import { t, helpText, LANGS, BEGINNER_FAQ, BEGINNER_FAQ_CONTEXT } from '../src/i18n.js';
import { buildBackupSql } from '../src/backup.js';
import { RULES_VERSION, WITHDRAWAL_PHRASES, hasCurrentConsent } from '../src/consent.js';
import { rulesPdfBytes } from '../src/rules-pdf.js';

const openAI = text => Response.json({ choices: [{ message: { content: text } }] });
const mockFetch = async (fn, body) => {
  const saved = globalThis.fetch;
  globalThis.fetch = fn;
  try { return await body(); } finally { globalThis.fetch = saved; }
};
function sqliteD1() {
  const sqlite = new DatabaseSync(':memory:');
  return { prepare(sql) {
    const stmt = sqlite.prepare(sql);
    let values = [];
    const obj = { bind(...args) { values = args; return obj; }, async first() { return stmt.get(...values) || null; }, async all() { return { results: stmt.all(...values) }; }, async run() { const r = stmt.run(...values); return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; } };
    return obj;
  }, async batch(statements) { return Promise.all(statements.map(s => s.run())); }, close() { sqlite.close(); } };
}

const AI_TEST_DB = sqliteD1();
await ensureSchema(AI_TEST_DB);
beforeEach(async () => {
  await AI_TEST_DB.prepare("DELETE FROM bot_state WHERE key LIKE 'ai_quota:%'").run();
});
const aiEnv = (env = {}) => ({
  DB: AI_TEST_DB,
  GROQ_FREE_PLAN_CONFIRMED: 'true',
  CLOUDFLARE_WORKERS_FREE_PLAN_CONFIRMED: 'true',
  OPENROUTER_ZDR_ONLY_CONFIRMED: 'true',
  OPENROUTER_DATA_COLLECTION_DENIED: 'true',
  ...env,
});

test('AI quota cleanup removes old UTC buckets and preserves the current day', async () => {
  const D = sqliteD1();
  try {
    await ensureSchema(D);
    await db.setState(D, 0, 'ai_quota:groq:requests:2026-12-12', '4');
    await db.setState(D, 0, 'ai_quota:groq:requests:2026-12-13', '2');
    await db.setState(D, 0, 'ai_quota:groq:requests-minute:2026-12-13:202612131234', '1');
    await db.pruneAiQuotaState(D, '2026-12-13');
    assert.equal(await db.getState(D, 0, 'ai_quota:groq:requests:2026-12-12'), null);
    assert.equal(await db.getState(D, 0, 'ai_quota:groq:requests:2026-12-13'), '2');
    assert.equal(await db.getState(D, 0, 'ai_quota:groq:requests-minute:2026-12-13:202612131234'), '1');
  } finally { D.close(); }
});

test('AI free-plan confirmation is mandatory before Groq or Cloudflare inference', async () => {
  let calls = 0;
  await mockFetch(async () => { calls++; return openAI('should not run'); }, async () => {
    await assert.rejects(
      ai.generateText({ DB: AI_TEST_DB, GROQ_API_KEY: 'fake', AI_PROVIDER_ORDER: 'groq' }, 'Hello'),
      /free-plan confirmation missing: GROQ_FREE_PLAN_CONFIRMED/
    );
    await assert.rejects(
      ai.generateText({ DB: AI_TEST_DB, AI: { run: async () => { calls++; return { response: 'should not run' }; } }, AI_PROVIDER_ORDER: 'cloudflare' }, 'Hello'),
      /free-plan confirmation missing: CLOUDFLARE_WORKERS_FREE_PLAN_CONFIRMED/
    );
  });
  assert.equal(calls, 0);
});

test('AI minute quota reservations use a minute-specific bucket and preserve the original output cap', async () => {
  const started = new Date();
  await mockFetch(async (url, opts) => {
    assert.match(url, /api\.groq\.com/);
    assert.equal(JSON.parse(opts.body).max_tokens, 4096);
    return openAI('ready');
  }, async () => {
    const result = await ai.generateText(aiEnv({ GROQ_API_KEY: 'fake', AI_PROVIDER_ORDER: 'groq' }), 'Hello');
    assert.equal(result.text, 'ready');
  });
  const finished = new Date();
  const day = started.toISOString().slice(0, 10);
  const minuteKeys = [...new Set([started, finished].map(value => value.toISOString().slice(0, 16).replace(/:/g, '')))];
  const requestCounts = await Promise.all(minuteKeys.map(minute =>
    db.getState(AI_TEST_DB, 0, `ai_quota:groq:requests-minute:${day}:${minute}`)
  ));
  const tokenCounts = await Promise.all(minuteKeys.map(minute =>
    db.getState(AI_TEST_DB, 0, `ai_quota:groq:tokens-minute:${day}:${minute}`)
  ));
  assert.equal(requestCounts.filter(value => value === '1').length, 1);
  assert.ok(tokenCounts.some(value => Number(value) > 4096));
});

test('AI quota cleanup removes prior UTC buckets but preserves current-day and unrelated state', async () => {
  const D = sqliteD1();
  try {
    await ensureSchema(D);
    await db.setState(D, 0, 'ai_quota:groq:requests:2026-12-12', '7');
    await db.setState(D, 0, 'ai_quota:groq:requests:2026-12-13', '4');
    await db.setState(D, 55, 'ai_quota:groq:requests:2026-12-12', '2');
    await db.setState(D, 0, 'unrelated-setting', 'keep');
    await db.pruneAiQuotaState(D, '2026-12-13');
    assert.equal(await db.getState(D, 0, 'ai_quota:groq:requests:2026-12-12'), null);
    assert.equal(await db.getState(D, 0, 'ai_quota:groq:requests:2026-12-13'), '4');
    assert.equal(await db.getState(D, 55, 'ai_quota:groq:requests:2026-12-12'), '2');
    assert.equal(await db.getState(D, 0, 'unrelated-setting'), 'keep');
  } finally { D.close(); }
});

test('AI daily quota exhaustion stops inference before contacting the provider', async () => {
  const day = new Date().toISOString().slice(0, 10);
  await db.reserveAiQuota(AI_TEST_DB, `ai_quota:groq:requests:${day}`, 450, 450);
  let calls = 0;
  await mockFetch(async () => { calls++; return openAI('should not run'); }, async () => {
    await assert.rejects(
      ai.generateText(aiEnv({ GROQ_API_KEY: 'fake', AI_PROVIDER_ORDER: 'groq' }), 'Hello'),
      /application free quota exhausted \(requests\)/
    );
  });
  assert.equal(calls, 0);
});

test('AI quota reservations are atomic under concurrent requests', async () => {
  const D = sqliteD1();
  try {
    await ensureSchema(D);
    const reservations = await Promise.all(Array.from({ length: 20 }, () =>
      db.reserveAiQuota(D, 'ai_quota:test:2026-12-13', 1, 5)
    ));
    assert.equal(reservations.filter(item => item.allowed).length, 5);
    assert.equal(reservations.filter(item => !item.allowed).length, 15);
    assert.equal(Number(await db.getState(D, 0, 'ai_quota:test:2026-12-13')), 5);
  } finally { D.close(); }
});
test('i18n dictionary contains no duplicate top-level translation keys', async () => {
  const source = await readFile(new URL('../src/i18n.js', import.meta.url), 'utf8');
  const match = source.match(/const S = \{([\s\S]*?)\n\};\n\nexport/);
  assert.ok(match, 'translation dictionary object is present');
  const keys = [...match[1].matchAll(/^  ([A-Za-z_$][\w$]*)\s*:/gm)].map(item => item[1]);
  const seen = new Set();
  const duplicates = [];
  for (const key of keys) {
    if (seen.has(key)) duplicates.push(key);
    seen.add(key);
  }
  assert.deepEqual(duplicates, [], `duplicate translation keys: ${duplicates.join(', ')}`);
});


test('v2.9 i18n handles literal strings and removes redundant PDF language-order captions', () => {
  assert.match(t('de', 'comprehension_group_intro'), /Leseverständnis/);
  assert.match(t('de', 'comprehension_score_heading'), /Ergebnisse/);
  assert.doesNotMatch(t('fa', 'rules_pdf_caption'), /ابتدا انگلیسی و سپس فارسی/);
  assert.doesNotMatch(t('en', 'rules_pdf_caption'), /English first, Persian second/i);
});

test('v2.9 report revision extracts quoted idioms from AI feedback into the vocabulary list', async () => {
  const env = aiEnv({
    AI_PROVIDER_ORDER: 'cloudflare',
    AI: { run: async () => ({ response: {
      revised: 'Berichte um halb sechs sind eine ganz andere Hausnummer.',
      translation: 'Reports at half past five are a different story.',
      feedback: 'Die Wendung „ganz andere Hausnummer“ ist besonders nützlich.',
      related: false, explanations: [],
      vocabulary: [{ german: 'Berichte', meaning_fa: 'گزارش‌ها', meaning_en: 'reports', meaning_de: 'Berichte' }],
    } }) },
  });
  const result = await ai.reviseReport(env, { text: 'Berichte um halb sechs sind eine ganz andere Hausnummer.', level: 'A2', lang: 'en' });
  assert.ok(result.vocabulary.some(x => x.german === 'ganz andere Hausnummer'));
});

test('v2.9 /translate generates Persian and English results together', async () => {
  const env = aiEnv({
    AI_PROVIDER_ORDER: 'cloudflare',
    AI: { run: async (_model, input) => {
      assert.match(input.messages[0].content, /independently into Persian and English/);
      return { response: { translation_fa: 'گزارش‌ها متفاوت هستند.', translation_en: 'The reports are different.' } };
    } },
  });
  assert.deepEqual(await ai.translateMessageBoth(env, 'Die Berichte sind anders.'), {
    fa: 'گزارش‌ها متفاوت هستند.', en: 'The reports are different.',
  });
});

test('v2.9 dictionary sentence shortcut extracts a German idiom instead of storing the whole sentence', async () => {
  const env = aiEnv({
    AI_PROVIDER_ORDER: 'cloudflare',
    AI: { run: async () => ({ response: { term: 'ganz andere Hausnummer' } }) },
  });
  assert.equal(await ai.extractDictionaryTerm(env, 'Berichte um halb sechs sind echt noch mal eine ganz andere Hausnummer!'),
    'ganz andere Hausnummer');
});

test('v2.9 admin dictionary suggestions have approve, reject, defer and edit actions; review/accept clean up transient messages', async () => {
  const learning = await readFile(new URL('../src/learning.js', import.meta.url), 'utf8');
  const privateSource = await readFile(new URL('../src/private.js', import.meta.url), 'utf8');
  assert.match(learning, /⏳ Check later/);
  assert.match(learning, /✏️ Edit/);
  assert.match(privateSource, /act === 'dl'/);
  assert.match(privateSource, /act === 'de'/);
  assert.match(privateSource, /deleteMessage\(user\.user_id, id\)/);
  assert.match(privateSource, /getReleaseReminderStates/);
  assert.match(privateSource, /Approved \$\{words\.length\} word\(s\)[\s\S]*?⬅️ Admin panel/);
});

test('v2.9 revised report is sent as a Telegram monospace preformatted block', async () => {
  const learning = await readFile(new URL('../src/learning.js', import.meta.url), 'utf8');
  assert.match(learning, /<pre>\$\{escHtml\(draft\.revised\)\}<\/pre>/);
});

test('native Cloudflare alone can revise reports and return object JSON', async () => {
  const env = aiEnv({ AI: { run: async (_model, input) => { assert.equal(input.response_format.type, 'json_object'); assert.equal('signal' in input, false); return {response:{revised:'Ich lerne Deutsch.',feedback:'Good',related:true}}; } } });
  assert.equal((await ai.reviseReport(env,{text:'Ich lernen Deutsch.',level:'A2',lang:'en'})).provider,'cloudflare');
});
test('plain-text FAQ and announcements respect FAQ override and do not request JSON', async () => {
  await mockFetch(async (url, opts) => { assert.match(url,/groq/); const body=JSON.parse(opts.body); assert.equal('response_format' in body,false); return openAI('Hallo!'); },async()=>{
    const env=aiEnv({GROQ_API_KEY:'fake',AI_FAQ_PROVIDER_ORDER:'groq',AI_PROVIDER_ORDER:'nvidia'});
    assert.equal((await ai.groqSupportChat(env,'de','A2',1,'Hallo',[],[],[])).response,'Hallo!');
    // These are two separate interactions; reset the local minute budget to
    // model a later minute without sleeping in the regression suite.
    await AI_TEST_DB.prepare("DELETE FROM bot_state WHERE key LIKE 'ai_quota:groq:%'").run();
    assert.equal((await ai.generateAnnouncement(env,'intro')).text,'Hallo!');
  });
});
test('translation extracts translated content and honors configured order', async () => {
  await mockFetch(async (url,opts)=>{assert.match(url,/groq/);assert.equal(JSON.parse(opts.body).response_format.type,'json_object');return openAI('{"translation":"Hello"}');},async()=>{
    assert.equal(await ai.translateMessage(aiEnv({GROQ_API_KEY:'fake',AI_PROVIDER_ORDER:'groq'}),'Hallo','en'),'Hello');
  });
});
test('provider failover covers HTTP errors and semantically invalid JSON', async()=>{
  await mockFetch(async(url)=>url.includes('groq')?new Response('bad key',{status:401}):openAI('{"revised":""}'),async()=>{
    const env=aiEnv({AI_PROVIDER_ORDER:'groq,nvidia,cloudflare',GROQ_API_KEY:'fake',NVIDIA_API_KEY:'fake',AI:{run:async()=>({response:'{"revised":"Ich bin da."}'})}});
    assert.equal((await ai.reviseReport(env,{text:'Ich bin da.',level:'A2'})).provider,'cloudflare');
  });
});
test('JSON mode rejected by endpoint retries without response_format',async()=>{
  let calls=0;
  await mockFetch(async(url,opts)=>{calls++;return JSON.parse(opts.body).response_format?new Response('unsupported',{status:400}):openAI('{"theme":"Familie","prompt":"Wer?"}');},async()=>{
    assert.equal((await ai.makeTheme(aiEnv({GROQ_API_KEY:'fake'}),'A2')).theme,'Familie');assert.equal(calls,2);
  });
});
test('native provider timeout fails over even if binding ignores cancellation',async()=>{
  const env=aiEnv({AI_PROVIDER_ORDER:'cloudflare,groq',AI:{run:()=>new Promise(()=>{})},GROQ_API_KEY:'fake'});
  await mockFetch(async()=>openAI('{"ok":true}'),async()=>{assert.equal((await ai.generateJson(env,'json',{timeoutMs:100,budgetMs:1000})).provider,'groq');});
});
test('empty response is rejected; unconfigured error is explicit',async()=>{
  await assert.rejects(ai.generateText({},'Hello'),/No AI provider configured/);
  await assert.rejects(ai.generateText(aiEnv({AI:{run:async()=>({})}}),'Hello'),/cloudflare/);
});
test('dictionary malformed choices fall through to next provider',async()=>{
  const word={word:'Haus',fa:'خانه',en:'house',de:'Gebäude',wrong_fa:['الف','ب','پ'],wrong_en:['a','b','c'],wrong_de:['a','b','c']};
  await mockFetch(async()=>openAI('{"word":"Haus"}'),async()=>{
    const result=await ai.translateWord(aiEnv({AI_PROVIDER_ORDER:'groq,cloudflare',GROQ_API_KEY:'fake',AI:{run:async()=>({response:word})}}),'Haus');assert.equal(result.en,'house');assert.equal(result.wrong_fa.length,3);
  });
});
test('fresh D1 schema, existing schema migration, draft persistence and FAQ/history/ban functions',async()=>{
  const D=sqliteD1();try{
    await ensureSchema(D);await ensureSchema(D);
    // A new connection wrapper emulates a cold start against an existing database.
    await ensureSchema({...D});
    const draft={user_id:1,chat_id:2,date:'2026-12-12',original:'draft',revised:'revised',translation:'ترجمه',created_at:1,updated_at:2,explanations:'[{"error":"test"}]',vocabulary:'[{"german":"Haus"}]'};
    await db.saveDraft(D,draft);assert.equal((await db.getDraft(D,1)).explanations,draft.explanations);assert.equal((await db.getDraft(D,1)).translation,'ترجمه');
    await db.saveDraft(D,{...draft,revised:'new'});assert.equal((await db.getDraft(D,1)).revised,'new');
    await db.addFAQEntry(D,'question','answer');assert.equal((await db.getFAQ(D))[0].answer,'answer');
    await db.updateFAQEntry(D,0,'q','a','en');assert.equal((await db.getFAQ(D))[0].answer,'a');
    await db.addGroqChatMessage(D,1,'user','Hallo');assert.equal((await db.getGroqChatHistory(D,1))[0].content,'Hallo');
    await db.clearGroqChatHistory(D,1);assert.deepEqual(await db.getGroqChatHistory(D,1),[]);
    await db.banGroqUser(D,1);assert.equal(await db.isGroqBanned(D,1),true);await db.unbanGroqUser(D,1);assert.equal(await db.isGroqBanned(D,1),false);
    await db.setCustomRules(D,{en:'rules'});assert.equal((await db.getCustomRules(D)).en,'rules');
    const id=await db.addVocabSuggestion(D,{german:'Haus'});assert.equal(await db.approveVocabSuggestion(D,id),true);
  }finally{D.close();}
});
test('translation records are isolated by chat and expire after 24 hours',async()=>{
  const D=sqliteD1();try{await ensureSchema(D);await db.setTranslationRecord(D,1,7,'en','one');await db.setTranslationRecord(D,2,7,'en','two');assert.equal((await db.getTranslationRecord(D,1,7,'en')).translation,'one');assert.equal((await db.getTranslationRecord(D,2,7,'en')).translation,'two');await db.setState(D,0,'translation_1_7_en',JSON.stringify({translation:'old',created_at:Date.now()-86400001}));assert.equal(await db.getTranslationRecord(D,1,7,'en'),null);}finally{D.close();}
});

test('translation quota reservations are atomic under concurrent requests', async () => {
  const D = sqliteD1();
  try {
    await ensureSchema(D);
    const now = Date.now();
    const windows = {
      now,
      minuteStart: now - 60_000,
      hourStart: now - 3_600_000,
      dayStart: now - 86_400_000,
    };
    const results = await Promise.all(Array.from({ length: 20 }, () =>
      db.reserveTranslationUsage(D, 77, -10077, windows)));
    assert.equal(results.filter(x => x.allowed).length, 10);
    assert.equal(results.filter(x => !x.allowed && x.limit === 'minute').length, 10);
    const stored = await D.prepare('SELECT COUNT(*) AS count FROM translation_usage_events').first();
    assert.equal(stored.count, 10);

    // The group-hour limit is independent of the per-user minute window.
    await D.prepare('DELETE FROM translation_usage_events').run();
    await D.prepare(
      'INSERT INTO translation_usage_events (user_id, chat_id, created_at) VALUES (?, ?, ?)'
    ).bind(1, -200, now - 10 * 60_000).run();
    for (let i = 0; i < 49; i++) {
      await D.prepare(
        'INSERT INTO translation_usage_events (user_id, chat_id, created_at) VALUES (?, ?, ?)'
      ).bind(i + 2, -200, now - 10 * 60_000).run();
    }
    const groupLimited = await db.reserveTranslationUsage(D, 900, -200, windows);
    assert.equal(groupLimited.allowed, false);
    assert.equal(groupLimited.limit, 'hour');

    // The per-user daily limit still applies when the minute/hour windows are clear.
    await D.prepare('DELETE FROM translation_usage_events').run();
    for (let i = 0; i < 200; i++) {
      await D.prepare(
        'INSERT INTO translation_usage_events (user_id, chat_id, created_at) VALUES (?, ?, ?)'
      ).bind(901, -300 - i, now - 2 * 60 * 60_000).run();
    }
    const dayLimited = await db.reserveTranslationUsage(D, 901, -999, windows);
    assert.equal(dayLimited.allowed, false);
    assert.equal(dayLimited.limit, 'day');
  } finally { D.close(); }
});

test('v2.7 JSON translation counters migrate into the atomic quota table without duplication', async () => {
  const D = sqliteD1();
  try {
    const now = Date.now();
    await D.prepare(
      'CREATE TABLE bot_state (chat_id INTEGER NOT NULL, key TEXT NOT NULL, value TEXT, PRIMARY KEY (chat_id, key))'
    ).run();
    await D.prepare('INSERT INTO bot_state (chat_id, key, value) VALUES (0, ?, ?)')
      .bind('translation_count_77', JSON.stringify(Array.from({ length: 10 }, (_, i) => now - i * 1000))).run();
    await D.prepare('INSERT INTO bot_state (chat_id, key, value) VALUES (0, ?, ?)')
      .bind('translation_count_group_-10077', JSON.stringify(Array.from({ length: 50 }, (_, i) => now - i * 1000))).run();

    await ensureSchema(D);
    let rows = await D.prepare('SELECT COUNT(*) AS count FROM translation_usage_events').first();
    assert.equal(rows.count, 60);
    await ensureSchema({ ...D });
    rows = await D.prepare('SELECT COUNT(*) AS count FROM translation_usage_events').first();
    assert.equal(rows.count, 60, 'the legacy migration marker and source keys prevent duplicate imports');

    const windows = {
      now,
      minuteStart: now - 60_000,
      hourStart: now - 3_600_000,
      dayStart: now - 86_400_000,
    };
    const userLimited = await db.reserveTranslationUsage(D, 77, -10077, windows);
    assert.equal(userLimited.limit, 'minute');
    const groupLimited = await db.reserveTranslationUsage(D, 88, -10077, windows);
    assert.equal(groupLimited.limit, 'hour');
  } finally { D.close(); }
});

test('translation quota events are included in database backups', async () => {
  const D = sqliteD1();
  try {
    await ensureSchema(D);
    await db.reserveTranslationUsage(D, 12, -1200, {
      now: Date.now(), minuteStart: Date.now() - 60_000,
      hourStart: Date.now() - 3_600_000, dayStart: Date.now() - 86_400_000,
    });
    const backup = await buildBackupSql(D);
    assert.equal(backup.counts.translation_usage_events, 1);
    assert.match(backup.sql, /DELETE FROM translation_usage_events;/);
    assert.match(backup.sql, /INSERT INTO translation_usage_events/);
  } finally { D.close(); }
});
test('AI diagnostics are configuration-only and never send inference requests', async () => {
  let calls = 0;
  const result = await ai.checkProviders({
    GROQ_API_KEY: 'must-not-be-exposed',
    GROQ_FREE_PLAN_CONFIRMED: 'true',
    AI: { run: async () => { calls++; throw new Error('must not run'); } },
  });
  assert.equal(calls, 0);
  assert.match(result[0], /no inference requests sent/i);
  assert.ok(result.some(line => line.includes('groq: configured for free routing')));
  assert.ok(result.some(line => line.includes('nvidia:')));
  assert.doesNotMatch(result.join('\n'), /must-not-be-exposed/);
});


test('Generic requests cannot activate NVIDIA, Gemini or Token Harbor', async () => {
  let calls = 0;
  await mockFetch(async () => { calls++; return openAI('should not run'); }, async () => {
    await assert.rejects(
      ai.generateText(aiEnv({ NVIDIA_API_KEY: 'fake', AI_PROVIDER_ORDER: 'nvidia' }), 'Hello'),
      /NVIDIA-hosted NIM API catalog access is for prototyping/
    );
    await assert.rejects(
      ai.generateText(aiEnv({ GEMINI_API_KEY: 'fake', GEMINI_FREE_TIER_NO_BILLING_CONFIRMED: 'true', AI_PROVIDER_ORDER: 'gemini' }), 'Hello', { providerConsents: { gemini: true } }),
      /GEMINI_SERVICE_ELIGIBILITY_CONFIRMED/
    );
    await assert.rejects(
      ai.generateText(aiEnv({ TOKENHARBOR_API_KEY: 'fake', TOKENHARBOR_FREE_MODE_CONFIRMED: 'true', TOKENHARBOR_MODEL: 'openai/gpt-oss-20b:free', AI_PROVIDER_ORDER: 'tokenharbor' }), 'Hello', { providerConsents: { tokenharbor: true } }),
      /Token Harbor free-route disclosure and verified per-user consent storage are implemented/
    );
  });
  assert.equal(calls, 0);
});

test('approved Cloudflare free model is used with the D1 quota guard', async () => {
  const result = await ai.generateJson(aiEnv({ AI: { run: async (model, input) => {
    assert.equal(model, '@cf/meta/llama-3.3-70b-instruct-fp8-fast');
    assert.equal(input.response_format.type, 'json_object');
    return { response: { ok: true } };
  } } }), 'Return JSON');
  assert.equal(result.data.ok, true);
  assert.equal(result.provider, 'cloudflare');
});

test('provider diagnostics retain useful safe HTTP error details without exposing credentials', async () => {
  await mockFetch(async () => Response.json({
    error: { message: 'No endpoints found for model openrouter/free' }
  }, { status: 404 }), async () => {
    await assert.rejects(
      ai.generateText(aiEnv({ OPENROUTER_API_KEY: 'sk-test-secret-value', AI_PROVIDER_ORDER: 'openrouter' }), 'Hello'),
      /openrouter \[openrouter\/free\] HTTP 404: No endpoints found for model openrouter\/free/
    );
  });

  let calls = 0;
  await mockFetch(async () => { calls++; return Response.json({ error: 'should not be called' }, { status: 401 }); }, async () => {
    await assert.rejects(
      ai.generateText(aiEnv({ ANTHROPIC_API_KEY: 'sk-test-secret-value', AI_PROVIDER_ORDER: 'anthropic' }), 'Hello'),
      /No AI provider configured/
    );
  });
  assert.equal(calls, 0);
});

test('Cloudflare inference errors and malformed response shapes are diagnosed clearly', async () => {
  await assert.rejects(
    ai.generateText(aiEnv({ AI: { run: async () => { throw new Error('Model not found: retired model'); } }, AI_PROVIDER_ORDER: 'cloudflare' }), 'Hello'),
    /cloudflare model @cf\/meta\/llama-3\.3-70b-instruct-fp8-fast inference failed: Model not found: retired model/
  );
  await assert.rejects(
    ai.generateText(aiEnv({ AI: { run: async () => ({ success: false, errors: [{ message: 'Model is unavailable' }] }) }, AI_PROVIDER_ORDER: 'cloudflare' }), 'Hello'),
    /cloudflare model @cf\/meta\/llama-3\.3-70b-instruct-fp8-fast inference failed: Model is unavailable/
  );
});


test('OpenRouter is blocked unless account-level ZDR-only and data-collection denial are confirmed', async () => {
  let calls = 0;
  await mockFetch(async () => { calls++; return openAI('should not run'); }, async () => {
    await assert.rejects(
      ai.generateText(aiEnv({ OPENROUTER_API_KEY: 'fake', OPENROUTER_ZDR_ONLY_CONFIRMED: undefined, AI_PROVIDER_ORDER: 'openrouter' }), 'Hello'),
      /privacy confirmation missing: OPENROUTER_ZDR_ONLY_CONFIRMED/
    );
    await assert.rejects(
      ai.generateText(aiEnv({ OPENROUTER_API_KEY: 'fake', OPENROUTER_DATA_COLLECTION_DENIED: undefined, AI_PROVIDER_ORDER: 'openrouter' }), 'Hello'),
      /privacy confirmation missing: OPENROUTER_DATA_COLLECTION_DENIED/
    );
  });
  assert.equal(calls, 0);
});

test('OpenRouter migrates the retired free model override to openrouter/free', async () => {
  await mockFetch(async (url, opts) => {
    assert.match(url, /openrouter\.ai\/api\/v1\/chat\/completions/);
    const body = JSON.parse(opts.body);
    assert.equal(body.model, 'openrouter/free');
    assert.equal(body.provider.zdr, true);
    assert.equal(body.provider.data_collection, 'deny');
    assert.equal(body.response_format.type, 'json_object');
    return openAI('{"ok":true}');
  }, async () => {
    const result = await ai.generateJson(aiEnv({
      OPENROUTER_API_KEY: 'fake',
      OPENROUTER_MODEL: 'openai/gpt-oss-20b:free',
      AI_PROVIDER_ORDER: 'openrouter',
    }), 'Return JSON');
    assert.equal(result.provider, 'openrouter');
    assert.equal(result.data.ok, true);
  });
});

test('Anthropic is removed and can never be selected', async () => {
  let calls = 0;
  await mockFetch(async () => { calls++; return openAI('should not run'); }, async () => {
    await assert.rejects(
      ai.generateText(aiEnv({ ANTHROPIC_API_KEY: 'fake', AI_PROVIDER_ORDER: 'anthropic' }), 'Hello'),
      /No AI provider configured/
    );
  });
  assert.equal(calls, 0);
  const source = await readFile(new URL('../src/ai.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /anthropicChat|ANTHROPIC_API_KEY|api\.anthropic\.com/);
});

test('NVIDIA adapter remains present but production inference is denied', async () => {
  let calls = 0;
  await mockFetch(async () => { calls++; return openAI('should not run'); }, async () => {
    await assert.rejects(
      ai.generateText(aiEnv({ NVIDIA_API_KEY: 'fake', AI_PROVIDER_ORDER: 'nvidia' }), 'Hello'),
      /NVIDIA-hosted NIM API catalog access is for prototyping/
    );
  });
  assert.equal(calls, 0);
  const source = await readFile(new URL('../src/ai.js', import.meta.url), 'utf8');
  assert.match(source, /integrate\.api\.nvidia\.com/);
});

test('Dahl and TokenRouter adapters remain present but are blocked from production routing', async () => {
  let calls = 0;
  await mockFetch(async () => { calls++; return openAI('should not run'); }, async () => {
    await assert.rejects(
      ai.generateText(aiEnv({ DAHL_API_KEY: 'fake', AI_PROVIDER_ORDER: 'dahl' }), 'Hello'),
      /balance cannot reliably distinguish free grant tokens/
    );
    await assert.rejects(
      ai.generateText(aiEnv({ TOKENROUTER_API_KEY: 'fake', AI_PROVIDER_ORDER: 'tokenrouter' }), 'Hello'),
      /upstream model inference may be billed/
    );
  });
  assert.equal(calls, 0);
});

test('AI provider diagnostics identify eligible and blocked providers without live calls', async () => {
  let calls = 0;
  const result = await ai.checkProviders(aiEnv({
    GROQ_API_KEY: 'fake',
    NVIDIA_API_KEY: 'fake', OPENROUTER_API_KEY: 'fake',
    AI: { run: async () => { calls++; throw new Error('must not run'); } },
  }));
  assert.equal(calls, 0);
  assert.ok(result.some(line => line.includes('groq: configured for free routing')));
  assert.ok(result.some(line => line.includes('nvidia: NVIDIA-hosted NIM')));
  assert.ok(result.some(line => line.includes('openrouter: configured for free routing')));
});

test('unapproved model overrides are rejected before provider inference', async () => {
  let calls = 0;
  await mockFetch(async () => { calls++; return openAI('should not run'); }, async () => {
    await assert.rejects(
      ai.generateText(aiEnv({ GROQ_API_KEY: 'fake', GROQ_MODEL: 'some-paid-model', AI_PROVIDER_ORDER: 'groq' }), 'Hello'),
      /model override is not approved for free-only inference/
    );
    await assert.rejects(
      ai.generateText(aiEnv({ OPENROUTER_API_KEY: 'fake', OPENROUTER_MODEL: 'openai/gpt-4o', AI_PROVIDER_ORDER: 'openrouter' }), 'Hello'),
      /only OpenRouter free model routes are permitted/
    );
  });
  assert.equal(calls, 0);
});

test('AI inference fails closed when D1 quota storage is unavailable', async () => {
  let calls = 0;
  await mockFetch(async () => { calls++; return openAI('ready'); }, async () => {
    await assert.rejects(
      ai.generateText(aiEnv({ DB: undefined, GROQ_API_KEY: 'fake', AI_PROVIDER_ORDER: 'groq' }), 'Hello'),
      /AI quota database is unavailable/
    );
  });
  assert.equal(calls, 0);
});

test('provider endpoint overrides cannot redirect private prompts', async () => {
  await mockFetch(async (url) => {
    assert.equal(url, 'https://api.groq.com/openai/v1/chat/completions');
    return openAI('safe');
  }, async () => {
    const result = await ai.generateText(aiEnv({
      GROQ_API_KEY: 'fake', GROQ_URL: 'https://attacker.example/v1/chat/completions',
      AI_PROVIDER_ORDER: 'groq',
    }), 'Hello');
    assert.equal(result.text, 'safe');
  });
});

test('Telegram announcement formatter converts Markdown to Telegram HTML', () => {
  assert.equal(ai.toTelegramHtml('**Title**\n- first item\n- second item'),
    '<b>Title</b>\n• first item\n• second item');
  assert.equal(ai.toTelegramHtml('<b>Title</b>\n**v2.3**'),
    '<b>Title</b>\n<b>v2.3</b>');
});

test('announcement draft generation is Groq-first and returns Telegram HTML', async () => {
  await mockFetch(async (url, opts) => {
    assert.match(url, /api\.groq\.com/);
    const body = JSON.parse(opts.body);
    assert.equal(body.response_format.type, 'json_object');
    assert.match(body.messages[0].content, /Telegram HTML/);
    return openAI(JSON.stringify({
      drafts: [{ slug: 'intro', text: '**سلام!**\n- به Strenger Lehrer خوش آمدید' }]
    }));
  }, async () => {
    const result = await ai.generateAnnouncementDrafts(
      aiEnv({ GROQ_API_KEY: 'fake' }),
      [{ slug: 'intro', title: 'Intro', source: 'Welcome users.' }]
    );
    assert.equal(result.provider, 'groq');
    assert.equal(result.drafts[0].text, '<b>سلام!</b>\n• به Strenger Lehrer خوش آمدید');
  });
});

test('v2.3 database supports capped announcement drafts, group broadcasts and deployment notices', async () => {
  const D = sqliteD1();
  try {
    await ensureSchema(D);
    for (let i = 1; i <= 11; i++) {
      await db.createAnnouncementDraft(D, {
        slug: `draft-${i}`, title: `Draft ${i}`, text: `<b>${i}</b>`,
        provider: 'test', created_at: i, updated_at: i,
      });
    }
    const drafts = await db.listAnnouncementDrafts(D, 10);
    assert.equal(drafts.length, 10);
    assert.equal(drafts[0].slug, 'draft-11');
    const edited = await db.updateAnnouncementDraft(D, drafts[0].id, '<b>Edited</b>', 'manual');
    assert.equal(edited.text, '<b>Edited</b>');

    const groupId = await db.createGroupBroadcast(D, 'سلام گروه', [-1001, -1002], 99, 2);
    const groupJob = await db.getRunningGroupBroadcast(D);
    assert.equal(groupJob.id, groupId);
    assert.deepEqual(JSON.parse(groupJob.chat_ids), [-1001, -1002]);
    await db.updateGroupBroadcast(D, groupId, 2, 2, 0, 'done');
    assert.equal((await db.getGroupBroadcast(D, groupId)).status, 'done');

    const notice = await db.createDeploymentNotice(D, 'version-test', 4);
    assert.equal(notice.total, 4);
    await db.updateDeploymentNotice(D, 'version-test', 100, 4, 0, 'done');
    assert.equal((await db.getDeploymentNotice(D, 'version-test')).status, 'done');
  } finally { D.close(); }
});

test('announcement retention never removes a draft while it is being published', async () => {
  const D = sqliteD1();
  try {
    await ensureSchema(D);
    const posting = await db.createAnnouncementDraft(D, {
      slug: 'old-posting-draft', title: 'Currently publishing', text: 'Keep me', provider: 'test',
    });
    assert.equal(await db.markAnnouncementPosting(D, posting.id), true);

    for (let i = 1; i <= 11; i++) {
      await db.createAnnouncementDraft(D, {
        slug: `new-draft-${i}`, title: `New draft ${i}`, text: `Text ${i}`, provider: 'test',
      });
    }

    assert.ok(await db.getAnnouncementDraft(D, posting.id), 'the in-flight posting row must survive retention');
    const visible = await db.listAnnouncementDrafts(D, 10);
    assert.equal(visible.length, 11, 'the ten newest non-posting rows plus all in-flight rows are visible');
    assert.equal(visible.find(x => x.id === posting.id)?.status, 'posting');
    const oldestNonPosting = await D.prepare(
      "SELECT id FROM announcement_drafts WHERE slug = 'new-draft-1'"
    ).first();
    assert.equal(oldestNonPosting, null, 'the oldest non-posting row is pruned once the ten-row window is exceeded');
  } finally { D.close(); }
});

test('v2.7 historical v2.2 help draft is relabeled without changing its channel message', async () => {
  const D = sqliteD1();
  try {
    await ensureSchema(D);
    const draft = await db.createAnnouncementDraft(D, {
      slug: 'v2.1-help-updates', title: '🧭 v2.1 · راهنما',
      text: '<b>🧭 v2.1 | دسترسی آسان‌تر به راهنما و پشتیبانی</b>', provider: 'template',
    });
    await db.markAnnouncementPosted(D, draft.id, 12345);
    assert.equal(await db.relabelAnnouncementDraft(D, draft.id, '🧭 v2.2 · راهنما', '<b>🧭 v2.2 | دسترسی آسان‌تر به راهنما و پشتیبانی</b>'), true);
    const updated = await db.getAnnouncementDraft(D, draft.id);
    assert.equal(updated.title, '🧭 v2.2 · راهنما');
    assert.equal(updated.status, 'posted');
    assert.equal(updated.channel_message_id, 12345);
  } finally { D.close(); }
  const source = await readFile(new URL('../src/private.js', import.meta.url), 'utf8');
  assert.match(source, /announcement_v22_help_label_migrated/);
  assert.match(source, /db\.relabelAnnouncementDraft/);
});

test('v2.7 announcement drafts can be deleted from the bot without deleting a channel post', async () => {
  const D = sqliteD1();
  try {
    await ensureSchema(D);
    const draft = await db.createAnnouncementDraft(D, {
      slug: 'manual-99-test', title: 'My own announcement', text: '<b>Hello</b>', provider: 'manual',
    });
    await db.markAnnouncementPosted(D, draft.id, 98765);
    const posted = await db.getAnnouncementDraft(D, draft.id);
    assert.equal(posted.channel_message_id, 98765);
    assert.equal(await db.deleteAnnouncementDraft(D, draft.id), true);
    assert.equal(await db.getAnnouncementDraft(D, draft.id), null);

    const posting = await db.createAnnouncementDraft(D, {
      slug: 'manual-99-posting', title: 'Publishing', text: 'Wait', provider: 'manual',
    });
    await db.markAnnouncementPosting(D, posting.id);
    assert.equal(await db.deleteAnnouncementDraft(D, posting.id), false);
    assert.ok(await db.getAnnouncementDraft(D, posting.id), 'a draft cannot be removed while it is publishing');
  } finally { D.close(); }

  const privateSource = await readFile(new URL('../src/private.js', import.meta.url), 'utf8');
  assert.match(privateSource, /a:anndelconfirm/);
  assert.match(privateSource, /db\.deleteAnnouncementDraft\(env\.DB, draftId\)/);
  assert.match(privateSource, /It will NOT delete or edit any message already published/);
  assert.match(privateSource, /a:annnew/);
  assert.match(privateSource, /slug: `manual-/);
  assert.doesNotMatch(privateSource, /deleteMessage\(ANNOUNCE_CHANNEL/);
});

test('everyone broadcast excludes every configured admin from recipient count and delivery', async () => {
  const D = sqliteD1();
  try {
    await ensureSchema(D);
    for (const id of [10, 20, 99]) await db.upsertUser(D, id, null, `User ${id}`);
    assert.equal(await db.countUsers(D, [99]), 2);
    assert.deepEqual((await db.getUsersAfter(D, 0, 20, [99])).map(x => x.user_id), [10, 20]);
    await db.createBroadcast(D, 'everyone hello', 99, 2);
    const delivered = [];
    const bot = { api: { sendMessage: async (chatId, text) => { delivered.push({ chatId, text }); return {}; } } };
    await seats.deliveryTick(bot, { DB: D, ADMIN_ID: '99' });
    assert.deepEqual(delivered.filter(x => x.text === 'everyone hello').map(x => x.chatId), [10, 20]);
  } finally { D.close(); }
});

test('private broadcast resumes at the rate-limited recipient without duplicating later deliveries', async () => {
  const D = sqliteD1();
  try {
    await ensureSchema(D);
    for (const id of [11, 22, 33]) await db.upsertUser(D, id, null, `User ${id}`);
    const jobId = await db.createBroadcast(D, 'one announcement', null, 3);
    const calls = [];
    let rateLimitOnce = true;
    const bot = { api: { sendMessage: async (id, text) => {
      if (text !== 'one announcement') return {};
      calls.push(id);
      if (id === 22 && rateLimitOnce) {
        rateLimitOnce = false;
        throw { error_code: 429, parameters: { retry_after: 1 } };
      }
      return {};
    } } };

    await seats.broadcastTick(bot, { DB: D });
    let job = await db.getBroadcast(D, jobId);
    assert.equal(job.last_user_id, 11);
    assert.equal(job.sent, 1);
    assert.equal(job.failed, 0);
    assert.deepEqual(calls, [11, 22]);

    await seats.broadcastTick(bot, { DB: D });
    job = await db.getBroadcast(D, jobId);
    assert.equal(job.status, 'done');
    assert.equal(job.sent, 3);
    assert.equal(job.failed, 0);
    assert.deepEqual(calls, [11, 22, 22, 33]);
  } finally { D.close(); }
});

test('group broadcast resumes at the rate-limited group without duplicating later deliveries', async () => {
  const D = sqliteD1();
  try {
    await ensureSchema(D);
    const jobId = await db.createGroupBroadcast(D, 'group notice', [-1001, -1002, -1003], null, 3);
    const calls = [];
    let rateLimitOnce = true;
    const bot = { api: { sendMessage: async (id, text) => {
      if (text !== 'group notice') return {};
      calls.push(id);
      if (id === -1002 && rateLimitOnce) {
        rateLimitOnce = false;
        throw { error_code: 429, parameters: { retry_after: 1 } };
      }
      return {};
    } } };

    await seats.groupBroadcastTick(bot, { DB: D });
    let job = await db.getGroupBroadcast(D, jobId);
    assert.equal(job.last_index, 1);
    assert.equal(job.sent, 1);
    assert.equal(job.failed, 0);
    assert.deepEqual(calls, [-1001, -1002]);

    assert.ok(job.retry_at>0);
    await D.prepare("UPDATE group_broadcasts SET retry_at=0 WHERE id=?").bind(jobId).run();
    await seats.groupBroadcastTick(bot, { DB: D });
    job = await db.getGroupBroadcast(D, jobId);
    assert.equal(job.status, 'done');
    assert.equal(job.sent, 3);
    assert.equal(job.failed, 0);
    assert.deepEqual(calls, [-1001, -1002, -1002, -1003]);
  } finally { D.close(); }
});

test('group broadcast sends Persian text to each selected group without user-language filtering', async () => {
  const D = sqliteD1();
  try {
    await ensureSchema(D);
    await db.createGroupBroadcast(D, 'سلام به همه اعضا', [-1001, -1002], 99, 2);
    const delivered = [];
    const bot = { api: { sendMessage: async (chatId, text) => { delivered.push({ chatId, text }); return {}; } } };
    await seats.deliveryTick(bot, { DB: D, ADMIN_ID: '99' });
    const groupMessages = delivered.filter(x => x.text === 'سلام به همه اعضا');
    assert.deepEqual(groupMessages.map(x => x.chatId), [-1001, -1002]);
    assert.ok(groupMessages.every(x => x.text === 'سلام به همه اعضا'));
  } finally { D.close(); }
});

test('each Worker version queues a one-time deployment notice in each user language', async () => {
  const D = sqliteD1();
  try {
    await ensureSchema(D);
    for (const [id, lang] of [[11, 'fa'], [22, 'en'], [33, 'de']]) {
      await db.upsertUser(D, id, null, `User ${id}`);
      await db.updateUser(D, id, { lang });
    }
    const delivered = [];
    const bot = { api: { sendMessage: async (chatId, text) => { delivered.push({ chatId, text }); return {}; } } };
    const env = { DB: D, CF_VERSION_METADATA: { id: 'version-2026-12-12' } };
    await seats.deliveryTick(bot, env);
    assert.deepEqual(delivered.map(x => x.chatId), [11, 22, 33]);
    assert.match(delivered[0].text, /ربات به نسخه v3\.1 به‌روزرسانی شد/);
    assert.match(delivered[0].text, /\/start/);
    assert.match(delivered[1].text, /bot has been updated to v3\.1/);
    assert.match(delivered[2].text, /Bot wurde auf v3\.1 aktualisiert/);
    const notice = await db.getDeploymentNotice(D, 'version-2026-12-12');
    assert.equal(notice.status, 'done');
    // A second cron tick for the same Worker version must not send duplicate notices.
    await seats.deliveryTick(bot, env);
    assert.equal(delivered.length, 3);
  } finally { D.close(); }
});

test('v2.9 release metadata creates a versioned draft and one admin review reminder per deployment', async () => {
  const D = sqliteD1();
  try {
    await ensureSchema(D);
    const delivered = [];
    const bot = { api: { sendMessage: async (chatId, text, extra = {}) => {
      delivered.push({ chatId, text, extra });
      return { message_id: 7000 + delivered.length };
    } } };
    await db.upsertUser(D, 99, 'admin', 'Admin');
    await db.updateUser(D, 99, { lang: 'en' });
    const env = { DB: D, ADMIN_ID: '99,99', CF_VERSION_METADATA: { id: 'worker-version-v2-7' } };
    await Promise.all([seats.deliveryTick(bot, env), seats.deliveryTick(bot, env)]);
    const reminder = delivered.find(x => x.chatId === 99);
    assert.ok(reminder, 'admin receives a private release reminder');
    assert.equal(delivered.filter(x => x.chatId === 99).length, 1, 'overlapping cron runs and duplicate ADMIN_ID values must not duplicate reminders');
    assert.deepEqual(seats.adminIds(env), [99], 'configured admin IDs are deduplicated');
    await db.setState(D, 0, 'release_admin_notice_old-worker-version_99', '7999');
    const pendingReminders = await db.getReleaseReminderStates(D, 99);
    assert.equal(pendingReminders.length, 2, 'release reminder lookup includes stale notices for this admin only');
    assert.ok(pendingReminders.every(x => x.key.endsWith('_99')));
    await db.setState(D, 0, pendingReminders[0].key, 'opened');
    assert.equal((await db.getReleaseReminderStates(D, 99)).length, 1, 'opened notices are no longer treated as pending');
    assert.equal(await db.claimState(D, 0, pendingReminders[0].key, 'sending:9999999999', 180), false,
      'opening a reminder keeps the idempotency marker and prevents it being resent');
    assert.match(reminder.text, /Strenger Lehrer v3\.1 deployed/);
    assert.doesNotMatch(reminder.text, /automatically|Please review/);
    const drafts = await db.listAnnouncementDrafts(D, 10);
    const draft = drafts.find(x => x.slug === 'release-worker-version-v2-7');
    assert.ok(draft, 'deployment creates an editable release draft');
    assert.match(draft.title, /v3\.1/);
    assert.match(draft.text, /نسخه ربات: v3\.1/);
    assert.match(draft.text, /Strenger Lehrer/);
    assert.match(draft.text, /\/start/);
    assert.doesNotMatch(draft.text, /پنل ادمین|گزارش مکالمات|CSV|بکاپ|لاگ مدیریتی/i);
    const button = reminder.extra.reply_markup.inline_keyboard[0][0];
    assert.equal(button.callback_data, `a:annopen:${draft.id}`);
    await seats.deliveryTick(bot, env);
    assert.equal(delivered.filter(x => x.chatId === 99).length, 1, 'same Worker version does not duplicate admin reminder');
  } finally { D.close(); }
});

test('v2.8 channel announcement footer always stamps the current version without duplicating old footer', () => {
  const first = withVersionFooter('<b>سلام!</b>', '2.9.0');
  assert.match(first, /نسخه ربات: v2\.9\.0/);
  const second = withVersionFooter(`${first}\n\n<i>📦 نسخه ربات: v2.4.1</i>`, '2.9.0');
  assert.equal((second.match(/نسخه ربات:/g) || []).length, 1);
  assert.match(second, /نسخه ربات: v2\.9\.0/);
  assert.equal(APP_VERSION, '3.1');
});

test('v2.6 AI conversation logs distinguish AI Support, report revisions and dictionary exchanges', async () => {
  const D = sqliteD1();
  try {
    await ensureSchema(D);
    await db.addAiSupportLog(D, { user_id: 11, lang: 'fa', question: 'سوال پشتیبانی', answer: 'پاسخ', feature: 'ai_support' });
    await db.addAiSupportLog(D, { user_id: 11, lang: 'fa', question: 'گزارش اولیه', answer: 'گزارش اصلاح‌شده', feature: 'report_revision' });
    await db.addAiSupportLog(D, { user_id: 22, lang: 'en', question: '/dictionary Erfahrung', answer: 'Experience', feature: 'dictionary' });
    await db.addAiSupportLog(D, { user_id: 11, lang: 'fa', question: 'Translate report', answer: 'ترجمه', feature: 'report_translation' });
    const rows = await db.getAiSupportLogs(D, 100);
    assert.deepEqual(new Set(rows.map(x => x.feature)), new Set(['ai_support', 'report_revision', 'dictionary', 'report_translation']));
    assert.ok(rows.some(x => x.question === 'گزارش اولیه' && x.answer === 'گزارش اصلاح‌شده'));
  } finally { D.close(); }
});

test('v2.6 adds the chatbot log feature column to an existing D1 database without resetting it', async () => {
  const D = sqliteD1();
  try {
    await D.prepare(`CREATE TABLE ai_support_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, username TEXT,
      first_name TEXT, lang TEXT NOT NULL, question TEXT NOT NULL, answer TEXT NOT NULL,
      provider TEXT, created_at INTEGER NOT NULL
    )`).run();
    await D.prepare(`INSERT INTO ai_support_logs (user_id, lang, question, answer, created_at)
      VALUES (7, 'en', 'old question', 'old answer', 1)`).run();
    await ensureSchema(D);
    const columns = (await D.prepare('PRAGMA table_info(ai_support_logs)').all()).results;
    assert.ok(columns.some(column => column.name === 'feature'));
    const old = await D.prepare('SELECT feature FROM ai_support_logs WHERE user_id = 7').first();
    assert.equal(old.feature, 'ai_support');
    await db.addAiSupportLog(D, { user_id: 8, lang: 'de', question: 'Neue Frage', answer: 'Neue Antwort', feature: 'report_revision' });
    assert.equal((await db.getAiSupportLogs(D, 10))[0].feature, 'report_revision');
  } finally { D.close(); }
});

test('v2.6 report revisions and dictionary translations are included in the downloadable audit trail', async () => {
  const learning = await readFile(new URL('../src/learning.js', import.meta.url), 'utf8');
  const privateSource = await readFile(new URL('../src/private.js', import.meta.url), 'utf8');
  const i18n = await readFile(new URL('../src/i18n.js', import.meta.url), 'utf8');
  const policy = await readFile(new URL('../assets/rules-bilingual.html', import.meta.url), 'utf8');
  assert.match(learning, /feature: preserveOriginal \? 'report_revision_followup' : 'report_revision'/);
  assert.match(learning, /feature: 'dictionary'/);
  assert.match(learning, /feature: 'report_translation'/);
  assert.match(learning, /feature: 'report_vocabulary'/);
  assert.match(privateSource, /Download Chatbot Logs \(CSV\)/);
  assert.match(privateSource, /feature.*question.*answer/s);
  assert.match(i18n, /rules_pdf_intro/);
  assert.doesNotMatch(i18n, /Privacy note: your draft, AI revision and translation may be stored/);
  assert.match(policy, /Your Telegram numeric user ID, first name, username and selected language/);
  assert.match(policy, /Questions and answers from AI Support/);
  assert.match(policy, /up to <b>two years from the date they are created<\/b>/);
  assert.match(policy, /active bot or group ban may be retained while that restriction remains active/);
});

test('v2.6 announcement preview and publishing both apply the version footer', async () => {
  const source = await readFile(new URL('../src/private.js', import.meta.url), 'utf8');
  assert.match(source, /const channelText = withVersionFooter\(announcementBody\(draft\), announcementVersion\(draft\)\)/);
  assert.match(source, /const publicBody = announcementBody\(draft\)/);
  assert.match(source, /if \(!publicBody\)/);
  assert.match(source, /ai\.postToChannel\(bot, env, channelText\)/);
  assert.match(source, /editMessageText\(ANNOUNCE_CHANNEL, draft\.channel_message_id, html/);
  assert.match(source, /✍️ Write a new announcement/);
});

test('main menu source no longer registers the AI prompt or initial-post action', async () => {
  const source = await (await import('node:fs/promises')).readFile(new URL('../src/private.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /bot\.command\('prompt'/);
  assert.doesNotMatch(source, /bot\.callbackQuery\('prompt'/);
  assert.doesNotMatch(source, /a:initpost/);
  assert.match(source, /a:bcgroups/);
  assert.match(source, /a:annedit/);
});


test('channel announcements are posted using Telegram HTML parse mode', async () => {
  const D = sqliteD1();
  try {
    await ensureSchema(D);
    let request = null;
    const bot = { api: { sendMessage: async (chatId, text, extra) => {
      request = { chatId, text, extra };
      return { message_id: 555 };
    } } };
    const result = await ai.postToChannel(bot, { DB: D, ANNOUNCE_CHANNEL_ID: '@testchannel' },
      '**سلام**\n- به کانال خوش آمدید');
    assert.equal(result.message_id, 555);
    assert.equal(request.chatId, '@testchannel');
    assert.equal(request.text, '<b>سلام</b>\n• به کانال خوش آمدید');
    assert.equal(request.extra.parse_mode, 'HTML');
    assert.equal((await ai.getLastChannelMessages({ DB: D }))[0].text, 'سلام\n• به کانال خوش آمدید');
  } finally { D.close(); }
});


test('revision prompt requests a faithful user-language translation and revisedReport returns it', async () => {
  const payload = {
    revised: 'Heute bin ich zur Arbeit gegangen.',
    translation: 'امروز به سر کار رفتم.',
    feedback: 'Sehr gut!', related: false, explanations: [], vocabulary: [],
  };
  await mockFetch(async (_url, opts) => {
    const request = JSON.parse(opts.body);
    assert.match(request.messages[0].content, /Translate the revised German report faithfully/);
    return openAI(JSON.stringify(payload));
  }, async () => {
    const result = await ai.reviseReport(aiEnv({ GROQ_API_KEY: 'fake', AI_PROVIDER_ORDER: 'groq' }), {
      text: 'Heute ich gehe Arbeit.', level: 'A2', lang: 'fa',
    });
    assert.equal(result.translation, payload.translation);
  });
});

test('translateWords returns one translated dictionary batch with quiz distractors', async () => {
  const item = {
    word: 'die Entscheidung', fa: 'تصمیم', en: 'decision', de: 'Eine Wahl zwischen Möglichkeiten.',
    wrong_fa: ['کتاب', 'خانه', 'زمان'], wrong_en: ['book', 'house', 'time'], wrong_de: ['ein Buch', 'ein Haus', 'eine Uhr'],
  };
  await mockFetch(async (_url, opts) => {
    const request = JSON.parse(opts.body);
    assert.match(request.messages[0].content, /Translate each exact German word or phrase/);
    return openAI(JSON.stringify({ items: [item] }));
  }, async () => {
    const result = await ai.translateWords(aiEnv({ GROQ_API_KEY: 'fake', AI_PROVIDER_ORDER: 'groq' }), ['die Entscheidung']);
    assert.equal(result.length, 1);
    assert.equal(result[0].fa, 'تصمیم');
    assert.equal(result[0].wrong_en.length, 3);
  });
});

test('v2.4 persists grouped word submissions, AI support Q&A logs and member display names', async () => {
  const D = sqliteD1();
  try {
    await ensureSchema(D);
    await db.addMember(D, -100, 11, 'alex_user', '2026-12-01', 'Alex');
    assert.equal((await db.getActiveMembers(D, -100))[0].username, 'Alex');

    const batchId = await db.addReportWordBatch(D, {
      user_id: 11, username: 'alex_user', first_name: 'Alex', chat_id: -100,
      report_date: '2026-12-12', report_text: 'Ich treffe eine Entscheidung.',
      words: [{ word: 'die Entscheidung', fa: 'تصمیم', en: 'decision', de: 'Eine Wahl.', wrong_fa: ['الف','ب','پ'], wrong_en: ['a','b','c'], wrong_de: ['x','y','z'] }],
      created_at: 100,
    });
    assert.equal(await db.countPendingReportWordBatches(D), 1);
    assert.equal((await db.getReportWordBatch(D, batchId)).first_name, 'Alex');
    assert.equal((await db.listPendingReportWordBatches(D))[0].id, batchId);
    await db.setReportWordBatchStatus(D, batchId, 'approved', 99, 101);
    assert.equal(await db.countPendingReportWordBatches(D), 0);

    await db.addAiSupportLog(D, { user_id: 11, username: 'alex_user', first_name: 'Alex', lang: 'fa', question: 'چطور گزارش بنویسم؟', answer: 'از منوی ربات شروع کن.', provider: 'groq', created_at: 102 });
    assert.equal(await db.countAiSupportLogs(D), 1);
    const log = (await db.getAiSupportLogs(D))[0];
    assert.equal(log.first_name, 'Alex');
    assert.equal(log.question, 'چطور گزارش بنویسم؟');
    assert.equal(log.answer, 'از منوی ربات شروع کن.');

    const translation = { word: 'die Entscheidung', fa: 'تصمیم', en: 'decision', de: 'Eine Wahl.', wrong_fa: ['الف','ب','پ'], wrong_en: ['a','b','c'], wrong_de: ['x','y','z'] };
    await db.addDictionarySuggestion(D, 11, translation, 103, 'approved');
    assert.equal((await db.getRandomApprovedWord(D)).word, 'die Entscheidung');
  } finally { D.close(); }
});

test('daily status is pinned once, edited after reports, and replaced on the next day', async () => {
  const D = sqliteD1();
  try {
    await ensureSchema(D);
    const today = logic.todayTehran();
    const chatId = -100123;
    await db.registerGroup(D, chatId, 'Test group');
    await db.addMember(D, chatId, 11, 'alex_user', '2026-12-01', 'Alex');
    await db.addMember(D, chatId, 22, 'sam_user', '2026-12-02', 'Sam');
    await db.setState(D, chatId, 'last_status', '77'); // v2.3's old replaceMessage status

    const sent = [];
    const edits = [];
    const pinned = [];
    const unpinned = [];
    const deleted = [];
    let nextId = 100;
    const bot = { api: {
      sendMessage: async (id, text, extra) => { const m = { message_id: ++nextId, chat_id: id, text, extra }; sent.push(m); return m; },
      editMessageText: async (id, messageId, text, extra) => { edits.push({ id, messageId, text, extra }); return true; },
      pinChatMessage: async (id, messageId) => { pinned.push({ id, messageId }); return true; },
      unpinChatMessage: async (id, messageId) => { unpinned.push({ id, messageId }); return true; },
      deleteMessage: async (id, messageId) => { deleted.push({ id, messageId }); return true; },
    } };

    const initialText = await buildDailyStatusText(D, chatId, today);
    assert.match(initialText, /tg:\/\/user\?id=11/);
    assert.match(initialText, /Alex/);
    assert.match(initialText, /\(11\)/);

    const firstIds = await refreshDailyStatus(bot, D, chatId, { date: today, forceNew: true });
    assert.equal(firstIds.length, 1);
    assert.equal(pinned.length, 1);
    assert.ok(deleted.some(x => x.messageId === 77));
    assert.equal(await db.getState(D, chatId, 'last_status'), null);
    assert.equal(sent[0].extra.parse_mode, 'HTML');

    await db.saveReport(D, chatId, 11, today, 'Ich lerne Deutsch.', 'hash', new Date().toISOString(), 0, 999);
    await refreshDailyStatus(bot, D, chatId, { date: today });
    assert.equal(edits.length, 1);
    assert.match(edits[0].text, /🟢/);
    assert.equal(edits[0].messageId, firstIds[0]);

    await db.addExcuse(D, chatId, 22, today);
    await refreshDailyStatus(bot, D, chatId, { date: today });
    assert.equal(edits.length, 2);
    assert.match(edits[1].text, /🟡/);
    assert.equal(edits[1].messageId, firstIds[0]);

    const tomorrow = new Date(`${today}T00:00:00Z`);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    const nextDate = tomorrow.toISOString().slice(0, 10);
    const secondIds = await refreshDailyStatus(bot, D, chatId, { date: nextDate, forceNew: true });
    assert.notEqual(secondIds[0], firstIds[0]);
    assert.equal(unpinned[0].messageId, firstIds[0]);
    assert.ok(deleted.some(x => x.messageId === firstIds[0]));
    assert.equal(pinned.length, 2);
    assert.equal(await db.getState(D, chatId, 'daily_status_date'), nextDate);
  } finally { D.close(); }
});

test('report workflow reuses the latest revision, attributes group posts, and no longer sends vocab to admins before posting', async () => {
  const fs = await import('node:fs/promises');
  const learning = await fs.readFile(new URL('../src/learning.js', import.meta.url), 'utf8');
  assert.match(learning, /revise\(ctx, user, lang, draft\.revised, text, true\)/);
  assert.match(learning, /Report by <a href="tg:\/\/user\?id=/);
  assert.match(learning, /ai\.toTelegramHtml\(draft\.revised\)/);
  assert.match(learning, /length >= limit && translationReady/);
  assert.match(learning, /if \(!String\(draft\.translation/);
  assert.match(learning, /bot\.callbackQuery\('r:translate'/);
  assert.match(learning, /report_words_/);
  assert.doesNotMatch(learning, /sendVocabularyToAdmin/);
});

test('AI Support logs are exported through an admin-only CSV action', async () => {
  const fs = await import('node:fs/promises');
  const source = await fs.readFile(new URL('../src/private.js', import.meta.url), 'utf8');
  assert.match(source, /db\.addAiSupportLog/);
  assert.match(source, /Download Chatbot Logs \(CSV\)/);
  assert.match(source, /row\.feature \|\| 'ai_support'/);
  assert.match(source, /reportbot-chatbot-conversations-/);
  assert.match(source, /new InputFile\(bytes,/);
});


test('v2.9 group translation accepts replies and returns Persian plus English', async () => {
  assert.deepEqual(extractTranslationSource({ message_id: 50, reply_to_message: { message_id: 44, text: 'Guten Morgen' } }, ''), {
    text: 'Guten Morgen', messageId: 44, isReply: true,
  });
  assert.deepEqual(extractTranslationSource({ message_id: 51 }, '  die Entscheidung  '), {
    text: 'die Entscheidung', messageId: 51, isReply: false,
  });
  assert.deepEqual(extractTranslationSource({ message_id: 52, reply_to_message: { message_id: 45, caption: 'Ein Bild' } }, ''), {
    text: 'Ein Bild', messageId: 45, isReply: true,
  });
  assert.equal(normalizeTranslationLanguage('fa', 'de'), 'fa');
  assert.equal(normalizeTranslationLanguage('de', 'en'), 'de');
  assert.equal(normalizeTranslationLanguage(null, 'fa-IR'), 'fa');
  assert.equal(normalizeTranslationLanguage('unsupported', 'xx'), 'en');

  const source = await readFile(new URL('../src/learning.js', import.meta.url), 'utf8');
  assert.match(source, /bot\.command\('translate'/);
  assert.match(source, /ai\.translateMessageBoth\(env, source\.text\)/);
  assert.match(source, /feature: 'group_translation'/);
  assert.match(source, /📚 \/dictionary/);
  assert.match(source, /bot\.callbackQuery\(\/\^gdict:/);
  assert.match(source, /submitDictionarySuggestion\(ctx, user, lang, request\.word/);
  assert.match(source, /source\.text\.length <= 120/);
});

test('group translation uses the one-time consent gate without a feature-level privacy popup', async () => {
  const learning = await readFile(new URL('../src/learning.js', import.meta.url), 'utf8');
  const i18n = await readFile(new URL('../src/i18n.js', import.meta.url), 'utf8');
  assert.doesNotMatch(learning, /translate_privacy_notice|group_translate_privacy_notice/);
  assert.doesNotMatch(i18n, /translate_privacy_notice/);
  assert.match(learning, /if \(!hasCurrentConsent\(user\) \|\| await db\.isBotAccessBanned/);
  assert.match(learning, /feature: 'group_translation'/);
  assert.match(learning, /addAiSupportLog\(env\.DB/);
});

test('word-selection parser accepts Persian and Arabic digits and separators', () => {
  assert.deepEqual(normalizeWordSelectionInput('۱،۳'), ['1', '3']);
  assert.deepEqual(normalizeWordSelectionInput('٢;٤'), ['2', '4']);
  assert.deepEqual(normalizeWordSelectionInput('1 3'), ['1', '3']);
  assert.deepEqual(normalizeWordSelectionInput('2, die Entscheidung'), ['2', 'die Entscheidung']);
  assert.deepEqual(normalizeWordSelectionInput('ganz andere Hausnummer, auf jeden Fall\nEntscheidung'), ['ganz andere Hausnummer', 'auf jeden Fall', 'Entscheidung']);
});


test('reports can be found by the Telegram message posted by the bot', async () => {
  const D = sqliteD1();
  try {
    await ensureSchema(D);
    await db.saveReport(D, -100, 77, logic.todayTehran(), 'Mein Bericht ist lang genug.', 'hash-77', new Date().toISOString(), 0, 9876);
    const report = await db.getReportByMessageId(D, -100, 9876);
    assert.equal(report.user_id, 77);
    assert.equal(report.message_id, 9876);
    assert.equal(await db.getReportByMessageId(D, -101, 9876), null);
  } finally { D.close(); }
});


test('flag and invalidate resolve report authors through the replied-to bot message ID', async () => {
  const fs = await import('node:fs/promises');
  const source = await fs.readFile(new URL('../src/index.js', import.meta.url), 'utf8');
  assert.match(source, /db\.getReportByMessageId\(env\.DB, chatId, replied\.message_id\)/);
  assert.match(source, /db\.getReportByMessageId\(env\.DB, ctx\.chat\.id, replied\.message_id\)/);
  assert.doesNotMatch(source, /const target = ctx\.message\?\.reply_to_message\?\.from/);
});


test('v2.4.1 menu keeps report as its first conditional action and secondary actions out', async () => {
  const source = await readFile(new URL('../src/private.js', import.meta.url), 'utf8');
  const menu = source.match(/async function showMenu\(ctx, user, note = ''\) \{([\s\S]*?)\n  \}\n\n  async function showSettings/);
  assert.ok(menu, 'main menu builder exists');
  const body = menu[1];
  assert.ok(body.indexOf('visibility.showWriteReport') >= 0);
  assert.ok(body.indexOf('visibility.showWriteReport') < body.indexOf('visibility.showChooseLevel'));
  assert.match(body, /'b_settings'/);
  assert.match(body, /'b_help'/);
  assert.doesNotMatch(body, /'b_theme'|'b_rem'|'b_lang'|'b_support'|'b_rules'/);
  assert.match(body, /visibility\.showChangeLevel/);
});

test('v2.4.1 settings screen owns reminder and language controls', async () => {
  const source = await readFile(new URL('../src/private.js', import.meta.url), 'utf8');
  const settings = source.match(/async function showSettings\(ctx, user, note = ''\) \{([\s\S]*?)\n  \}/);
  assert.ok(settings, 'settings screen exists');
  assert.match(settings[1], /'b_rem'/);
  assert.match(settings[1], /'b_lang'/);
  assert.match(source, /bot\.callbackQuery\('settings'/);
  assert.match(source, /return showSettings\(ctx, \{ \.\.\.user, reminders \}/);
  assert.match(source, /if \(returnTo === 'settings'\) return showSettings/);
});

test('v2.4.1 report start shows the current theme and prompt together', async () => {
  const source = await readFile(new URL('../src/learning.js', import.meta.url), 'utf8');
  const start = source.match(/async function start\(ctx, user, lang\) \{([\s\S]*?)\n  \}/);
  assert.ok(start, 'report start handler exists');
  assert.match(start[1], /db\.getTheme/);
  assert.match(start[1], /'theme_current'/);
  assert.match(start[1], /'report_ask'/);
  assert.match(start[1], /const prompt = ai\.toTelegramHtml\(`\$\{themeText\}\\n\\n\$\{t\(lang, 'report_ask'\)\}`\)/);
  assert.match(start[1], /parse_mode: 'HTML'/);
});

test('v2.4.1 channel onboarding follows the language selected by the user', async () => {
  const privateSource = await readFile(new URL('../src/private.js', import.meta.url), 'utf8');
  assert.match(privateSource, /t\(user\.lang, 'channel_join_title'\)/);
  assert.match(privateSource, /t\(user\.lang, 'channel_join_text'\)/);
  assert.doesNotMatch(privateSource, /channel_join_bilingual|channel_not_joined_bilingual/);
});


test('v2.5 main menu shows group actions only for members', () => {
  const menu = getMainMenuVisibility({ hasLevel: true, isMember: true, isQueued: false });
  assert.equal(menu.showWriteReport, true);
  assert.equal(menu.showQueuePosition, false);
  assert.equal(menu.showStreak, true);
  assert.equal(menu.showLeaderboard, true);
  assert.equal(menu.showChangeLevel, true);
});

test('v2.5 queued users see queue position but not report or group statistics', () => {
  const menu = getMainMenuVisibility({ hasLevel: true, isMember: false, isQueued: true });
  assert.equal(menu.showWriteReport, false);
  assert.equal(menu.showQueuePosition, true);
  assert.equal(menu.showStreak, false);
  assert.equal(menu.showLeaderboard, false);
  assert.equal(menu.showChangeLevel, true);
});

test('v2.5 users without a group or queue can choose a level and see queue status', () => {
  const menu = getMainMenuVisibility({ hasLevel: false, isMember: false, isQueued: false });
  assert.equal(menu.showChooseLevel, true);
  assert.equal(menu.showWriteReport, false);
  assert.equal(menu.showQueuePosition, true);
  assert.equal(menu.showStreak, false);
  assert.equal(menu.showLeaderboard, false);
  assert.equal(menu.showChangeLevel, false);
});

test('v2.5 Change level is in Settings and its picker returns to Settings', async () => {
  const source = await readFile(new URL('../src/private.js', import.meta.url), 'utf8');
  const settings = source.match(/async function showSettings\(ctx, user, note = ''\) \{([\s\S]*?)\n  \}/);
  assert.ok(settings, 'settings screen exists');
  assert.match(settings[1], /if \(user\.level\) kb\.text\(t\(lang, 'b_change'\), 'chg_settings'\)/);
  assert.match(source, /openChangeLevel\(ctx, user, lang, 'settings', 'chgset'\)/);
  assert.match(source, /levelKb\(prefix, lang, backTo\)/);
  const menu = source.match(/async function showMenu\(ctx, user, note = ''\) \{([\s\S]*?)\n  \}\n\n  async function showSettings/);
  assert.ok(menu, 'main menu builder exists');
  assert.match(menu[1], /visibility\.showChangeLevel/);
  assert.match(menu[1], /'b_change'\), 'chg'/);
});


test('v2.9 report dictionary suggestions support up to ten selected/custom words', () => {
  const state = {
    report_text: 'Ich möchte mich entscheiden und auf jeden Fall mehr lernen.',
    vocabulary: [
      { german: 'mich entscheiden' },
      { german: 'auf jeden Fall' },
      { german: 'mehr lernen' },
    ],
    selected: [],
    custom: [],
  };
  const one = toggleSuggestedWord(state, 0);
  assert.deepEqual(one.selected, [0]);
  const all = toggleAllSuggestedWords(one);
  assert.deepEqual(all.selected, [0, 1, 2]);
  const deselected = toggleAllSuggestedWords(all);
  assert.deepEqual(deselected.selected, []);
  const partlyCustom = { ...state, custom: ['mich entscheiden', 'auf jeden Fall'], selected: [] };
  const allRemaining = toggleAllSuggestedWords(partlyCustom);
  assert.deepEqual(allRemaining.selected, [0, 1, 2]);
  assert.deepEqual(toggleAllSuggestedWords(allRemaining).selected, []);
  const custom = addCustomReportWords({ ...state, selected: [0] }, ['auf jeden Fall', 'mehr lernen']);
  assert.equal(custom.ok, true);
  assert.deepEqual(custom.state.custom, ['auf jeden Fall', 'mehr lernen']);
  assert.equal(custom.state.selected.length + custom.state.custom.length, 3);
});

test('v2.9 custom dictionary words must occur in the report and cannot exceed ten total', () => {
  const state = {
    report_text: 'Ich lerne Deutsch und arbeite jeden Tag. Morgen gehe ich spazieren und koche am Abend.',
    vocabulary: [{ german: 'Deutsch' }, { german: 'jeden Tag' }],
    selected: [0, 1],
    custom: ['arbeite'],
  };
  const invalid = addCustomReportWords(state, ['nicht vorhanden']);
  assert.equal(invalid.ok, false);
  assert.equal(invalid.reason, 'not_in_report');
  const full = {
    ...state,
    selected: [0, 1],
    custom: ['arbeite', 'Morgen', 'gehe', 'ich', 'spazieren', 'und', 'koche', 'am'],
  };
  const overLimit = addCustomReportWords(full, ['Abend']);
  assert.equal(overLimit.ok, false);
  assert.equal(overLimit.reason, 'max');
});

test('v2.5.1 report-word prompt is callback-button driven, not number-text driven', async () => {
  const source = await readFile(new URL('../src/learning.js', import.meta.url), 'utf8');
  assert.match(source, /r:words:toggle:/);
  assert.match(source, /r:words:all/);
  assert.match(source, /r:words:custom/);
  assert.match(source, /r:words:submit/);
  assert.match(source, /state\.awaiting_custom/);
  assert.doesNotMatch(source, /acceptWordSelection/);
  const i18n = await readFile(new URL('../src/i18n.js', import.meta.url), 'utf8');
  assert.match(i18n, /Tap the numbered buttons/);
  assert.match(i18n, /Tap the numbered buttons[\s\S]*?دکمه‌های شماره‌دار/);
});

test('v2.5.1 temporary message queue stores timers and next-action cleanup separately', async () => {
  const DB = sqliteD1();
  await ensureSchema(DB);
  await db.scheduleMessageDeletion(DB, -1001, 21, 200, 'timer');
  await db.scheduleMessageDeletion(DB, -1001, 22, 0, 'next_action');
  const deleted = [];
  const bot = { api: { deleteMessage: async (chatId, messageId) => { deleted.push([chatId, messageId]); return true; } } };
  assert.equal(await cleanupChatMessages(bot, DB, -1001, true, 199), 2);
  assert.deepEqual(deleted, [[-1001, 21], [-1001, 22]]);
  // A new action also clears temporary confirmations before their 30-second fallback timer.
  await db.scheduleMessageDeletion(DB, -1001, 23, 230, 'timer');
  assert.equal(await cleanupChatMessages(bot, DB, -1001, true, 199), 1);
  assert.deepEqual(deleted, [[-1001, 21], [-1001, 22], [-1001, 23]]);
  await db.scheduleMessageDeletion(DB, -1002, 24, 200, 'timer');
  assert.equal(await cleanupDueMessages(bot, DB, 199), 0);
  assert.equal(await cleanupDueMessages(bot, DB, 200), 1);
  assert.deepEqual(deleted, [[-1001, 21], [-1001, 22], [-1001, 23], [-1002, 24]]);
  DB.close();
});

test('v2.5.1 pinned-message service notifications are deleted while the pinned status remains', async () => {
  const source = await readFile(new URL('../src/index.js', import.meta.url), 'utf8');
  assert.match(source, /bot\.on\('message:pinned_message', async \(ctx\) => \{/);
  assert.match(source, /daily_status_ids/);
  assert.match(source, /if \(dailyIds\.includes\(pinnedId\)\) await ctx\.deleteMessage\(\)\.catch/);
  const status = await readFile(new URL('../src/status.js', import.meta.url), 'utf8');
  assert.match(status, /pinChatMessage\(chatId, ids\[0\], \{ disable_notification: true \}\)/);
});

test('v2.5.1 slash commands are deleted before their handlers respond', async () => {
  const source = await readFile(new URL('../src/index.js', import.meta.url), 'utf8');
  const middleware = source.match(/bot\.use\(async \(ctx, next\) => \{([\s\S]*?)\n  \}\);/);
  assert.ok(middleware);
  assert.ok(middleware[1].indexOf('deleteMessage(commandMessage.chatId') < middleware[1].indexOf('await next()'));
});

test('v2.5.1 reminder and deployment notice messages are removed at the intended lifecycle points', async () => {
  const seatsSource = await readFile(new URL('../src/seats.js', import.meta.url), 'utf8');
  assert.match(seatsSource, /export async function clearPreviousDayReminders/);
  assert.match(seatsSource, /reminder_message_id/);
  assert.match(seatsSource, /deployment_notice_message_id/);
  const indexSource = await readFile(new URL('../src/index.js', import.meta.url), 'utf8');
  assert.match(indexSource, /clearPreviousDayReminders\(bot, env\)/);
  const privateSource = await readFile(new URL('../src/private.js', import.meta.url), 'utf8');
  assert.match(privateSource, /deployment_notice_message_id/);
});

test('v2.5.1 report publication removes only the review summary and preserves the report content', async () => {
  const source = await readFile(new URL('../src/learning.js', import.meta.url), 'utf8');
  assert.match(source, /report_preview_summary_\$\{userId\}/);
  assert.match(source, /deleteMessage\(userId, summaryId\)/);
  assert.match(source, /The revised report, translation and original user input remain available for comparison/);
  assert.match(source, /if \(mode === 'revise'\) await ctx\.deleteMessage/);
});

test('v2.5.1 new backups replace the previous document only after a new backup was sent', async () => {
  const source = await readFile(new URL('../src/private.js', import.meta.url), 'utf8');
  const backup = source.match(/async function doBackup\(ctx\) \{([\s\S]*?)\n  \}/);
  assert.ok(backup);
  assert.ok(backup[1].indexOf('replyWithDocument') < backup[1].indexOf('deleteMessage(ctx.chat.id, id)'));
  assert.match(backup[1], /last_backup_messages/);
});

test('v2.5.1 broadcast completion notices are scheduled for deletion', async () => {
  const source = await readFile(new URL('../src/seats.js', import.meta.url), 'utf8');
  assert.equal((source.match(/scheduleMessageDeletion\(env\.DB, job\.admin_id/g) || []).length, 2);
});


test('v2.5.1 midnight reminder cleanup deletes stored Telegram messages and clears D1 state in batches', async () => {
  const DB = sqliteD1();
  await ensureSchema(DB);
  await db.setState(DB, 1001, 'reminder_message_id', '51');
  await db.setState(DB, 1002, 'reminder_message_id', '52');
  const deleted = [];
  const bot = { api: { deleteMessage: async (chatId, messageId) => { deleted.push([chatId, messageId]); return true; } } };
  await seats.clearPreviousDayReminders(bot, { DB });
  assert.deepEqual(deleted, [[1001, 51], [1002, 52]]);
  assert.equal(await db.getState(DB, 1001, 'reminder_message_id'), null);
  assert.equal(await db.getState(DB, 1002, 'reminder_message_id'), null);
  DB.close();
});

test('v2.5.1 private screens and shared cleanup helpers are wired into the production bot', async () => {
  const index = await readFile(new URL('../src/index.js', import.meta.url), 'utf8');
  const privateSource = await readFile(new URL('../src/private.js', import.meta.url), 'utf8');
  assert.match(index, /registerPrivate\(bot, env, learning, helpers\)/);
  assert.match(index, /const bot = createBot\(env, executionCtx\)/);
  assert.match(index, /cleanupChatMessages\(bot, env\.DB, activeChatId, true\)/);
  assert.match(privateSource, /export function registerPrivate\(bot, env, learning, helpers = \{\}\)/);
  assert.match(privateSource, /helpers\.sendTemporary/);
});


test('v2.6 official Strenger Lehrer brand is used in bot prompts and release drafts', async () => {
  const ai = await readFile(new URL('../src/ai.js', import.meta.url), 'utf8');
  const privateSource = await readFile(new URL('../src/private.js', import.meta.url), 'utf8');
  const seatsSource = await readFile(new URL('../src/seats.js', import.meta.url), 'utf8');
  const release = await readFile(new URL('../src/release.js', import.meta.url), 'utf8');
  for (const source of [ai, privateSource, seatsSource, release]) {
    assert.doesNotMatch(source, /\u0627\u0633\u062a\u0631\u0627\u0648\u0698\u0647/);
  }
  assert.match(ai, /Strenger Lehrer/);
  assert.match(seatsSource, /Strenger Lehrer \$\{versionLabel\} deployed/);
  assert.match(release, /APP_VERSION = '3\.1'/);
});


test('v2.6 admin landing panel has the exact primary row order and moves configuration into Settings', async () => {
  const source = await readFile(new URL('../src/private.js', import.meta.url), 'utf8');
  const menuStart = source.indexOf('async function showAdminMenu');
  const overviewStart = source.indexOf('async function showAdminOverview', menuStart);
  const settingsStart = source.indexOf('async function showAdminSettings', overviewStart);
  const backStart = source.indexOf('const aBack', settingsStart);
  const menu = source.slice(menuStart, overviewStart);
  const settings = source.slice(settingsStart, backStart);
  const overview = source.slice(overviewStart, settingsStart);
  assert.ok(menu.indexOf("text('📢 Broadcast'") < menu.indexOf("text('📣 Announcements'"));
  assert.ok(menu.indexOf("text('📣 Announcements'") < menu.indexOf("text(`📥 Inbox"));
  assert.ok(menu.indexOf("text(`📥 Inbox") < menu.indexOf("text(`📥 Words suggested"));
  assert.doesNotMatch(menu, /a:(?:lim|miss|ref|rules|faq|bk|quiz|aitest)/);
  for (const action of ['a:lim', 'a:miss', 'a:ref', 'a:quiz', 'a:rules', 'a:faq', 'a:aitest', 'a:texts']) {
    assert.ok(settings.includes(action), `Settings contains ${action}`);
  }
  assert.match(overview, /seats\.buildSummary/);
  assert.match(overview, /a:bk/);
  assert.match(source, /act === 'overview' \|\| act === 'sum' \|\| act === 'grp'/);
});

test('v2.6 direct Contact Admin action exists only in Help and AI Support has no Thinking message', async () => {
  const source = await readFile(new URL('../src/private.js', import.meta.url), 'utf8');
  const i18n = await readFile(new URL('../src/i18n.js', import.meta.url), 'utf8');
  assert.equal((source.match(/b_contact_admin/g) || []).length, 1);
  assert.match(source, /async function showHelpMenu[\s\S]*b_contact_admin/);
  assert.doesNotMatch(source, /ai_support_typing|typingMessage|🤖 Thinking/);
  assert.doesNotMatch(i18n, /ai_support_typing|Thinking\.\.\./);
  assert.match(source, /ai_support_\$\{user\.user_id\}/);
  assert.match(source, /async \(ctx, user, lang\) => \{\s*await db\.delState\(env\.DB, 0, `ai_support_/);
});

test('v2.6 admins can use AI Support without learner onboarding', async () => {
  const source = await readFile(new URL('../src/private.js', import.meta.url), 'utf8');
  const aiSource = await readFile(new URL('../src/ai.js', import.meta.url), 'utf8');
  assert.match(source, /const user = isAdmin\(ctx\.from\.id\) && supportRoute \? await getUser\(ctx\) : await gate\(ctx\)/);
  assert.match(source, /const userRecord = isAdmin\(ctx\.from\.id\) && aiSupportState \? await getUser\(ctx\) : await gate\(ctx\)/);
  assert.match(source, /isAdmin\(user\.user_id\) \? false : await db\.isGroqBanned/);
  assert.match(source, /BEGINNER_FAQ_CONTEXT/);
  assert.match(aiSource, /filterPublicSupportContext/);
});

test('v2.6 AI answers are converted to Telegram HTML without Markdown asterisks', () => {
  const html = ai.toTelegramHtml('**Bold**\n*italic*\n* bullet\nUse `code`');
  assert.match(html, /<b>Bold<\/b>/);
  assert.match(html, /<i>italic<\/i>/);
  assert.match(html, /• bullet/);
  assert.match(html, /<code>code<\/code>/);
  assert.doesNotMatch(html, /\*/);
  assert.equal(ai.toTelegramHtml('<b onclick="x">Bold</b> x < 3'), '<b>Bold</b> x &lt; 3');
});

test('v2.6 AI Support filters admin-only context and refuses admin-feature questions', () => {
  const visible = ai.filterPublicSupportContext([
    'Users can write a daily report and receive a revision.',
    'Admin panel: broadcast, backup and CSV logs.',
    'Use the daily theme to practise German.',
    'Refresh queues from admin settings.',
    'Admin review: internal-only controls.',
  ]);
  assert.deepEqual(visible, [
    'Users can write a daily report and receive a revision.',
    'Use the daily theme to practise German.',
  ]);
  assert.equal(ai.isAdminOnlySupportQuestion('How do I create a database backup?'), true);
  assert.equal(ai.isAdminOnlySupportQuestion('پنل ادمین کجاست؟'), true);
  assert.equal(ai.isAdminOnlySupportQuestion('How can I change the minimum report length?'), true);
  assert.equal(ai.isAdminOnlySupportQuestion('How do I write my daily report?'), false);
});

test('v2.8 channel release notes are limited to user-facing features', async () => {
  assert.ok(RELEASE_NOTES.includes('/start'));
  assert.ok(RELEASE_NOTES.includes('امتیاز'));
  assert.doesNotMatch(RELEASE_NOTES, /پنل ادمین|ارسال همگانی|بکاپ|گزارش مکالمات|CSV|کلید API|Groq|Cloudflare/i);
  assert.match(ai.toTelegramHtml('**Update**\n* simpler chat'), /<b>Update<\/b>/);
  const privateSource = await readFile(new URL('../src/private.js', import.meta.url), 'utf8');
  assert.match(privateSource, /publicAnnouncementBody/);
  assert.match(privateSource, /if \(!publicBody\)/);
});

test('v2.6 invite link message is replaced after a new invite and removed after successful join', async () => {
  const D = sqliteD1();
  try {
    await ensureSchema(D);
    await db.upsertUser(D, 44, 'learner', 'Learner');
    await db.updateUser(D, 44, { lang: 'en' });
    await db.setState(D, 44, 'group_invite_message_id', '123');
    const events = [];
    const bot = { api: {
      deleteMessage: async (chatId, messageId) => { events.push(['delete', chatId, messageId]); },
      sendMessage: async (chatId, text, extra) => {
        events.push(['send', chatId, text, extra]);
        return { message_id: 456 };
      },
    } };
    await seats.sendInvite(bot, { DB: D }, 44, 'A2', 'https://t.me/+example');
    assert.equal(events[0][0], 'send');
    assert.deepEqual(events[1], ['delete', 44, 123]);
    assert.equal(await db.getState(D, 44, 'group_invite_message_id'), '456');
    const indexSource = await readFile(new URL('../src/index.js', import.meta.url), 'utf8');
    assert.match(indexSource, /deleteMessage\(user\.id, inviteMessageId\)/);
    assert.match(indexSource, /priv\.openMainMenu\(user\.id\)/);
  } finally { D.close(); }
});


test('v2.6 announcement drafts include the missing public-facing Persian v2.1 history', async () => {
  const source = await readFile(new URL('../src/private.js', import.meta.url), 'utf8');
  assert.match(source, /slug: 'v2\.1-ai-reporting'/);
  assert.match(source, /slug: 'v2\.1-help-updates'/);
  assert.match(source, /announcement_history_v26_seeded/);
  assert.match(source, /if \(!historySeeded\)/);
  assert.match(source, /const aiMissing = missing\.filter\(x => !x\.templateOnly\)/);

  const firstStart = source.indexOf("slug: 'v2.1-ai-reporting'");
  const secondStart = source.indexOf("slug: 'v2.1-help-updates'");
  const end = source.indexOf("slug: 'v2.3'");
  assert.ok(firstStart >= 0 && secondStart > firstStart && end > secondStart);
  const first = source.slice(firstStart, secondStart);
  const second = source.slice(secondStart, end);
  for (const publicDraft of [first, second]) {
    assert.match(publicDraft, /templateOnly: true/);
    assert.match(publicDraft, /fallback:/);
  }
  assert.match(first, /#bericht/);
  assert.match(first, /۱۰ امتیاز/);
  assert.match(first, /آزمون‌های چهارگزینه‌ای/);
  assert.match(second, /FAQ/);
  assert.match(second, /AI Support/);
  assert.match(second, /\/start/);

  // The actual channel-ready templates must not expose internal admin operations.
  const fallbackA = first.match(/fallback: `([\s\S]*?)`,\s*\n\s*\},/);
  const fallbackB = second.match(/fallback: `([\s\S]*?)`,\s*\n\s*\},/);
  assert.ok(fallbackA && fallbackB);
  for (const fallback of [fallbackA[1], fallbackB[1]]) {
    assert.doesNotMatch(fallback, /broadcast|بکاپ|پنل ادمین|گزارش مکالمات|تأیید ادمین|مدیریت پیش‌نویس/i);
  }
});

test('historical announcement drafts retain their own version footer, not current v2.8', () => {
  assert.equal(announcementVersion({ slug: 'changelog-v1' }), '1.1–1.8');
  assert.equal(announcementVersion({ slug: 'v2-intro' }), '2.0–2.1');
  assert.equal(announcementVersion({ slug: 'v2.1-ai-reporting' }), '2.1');
  assert.equal(announcementVersion({ slug: 'v2.1-help-updates' }), '2.2');
  assert.equal(announcementVersion({ slug: 'v2.3' }), '2.3');
  assert.equal(announcementVersion({ slug: 'release-worker-v2-6' }), '2.6');
  assert.equal(announcementVersion({ slug: 'release-worker-v2-7' }), '2.7');
  assert.match(withVersionFooter('تغییرات نسخه ۲.۱', announcementVersion({ slug: 'v2.1-ai-reporting' })), /نسخه ربات: v2\.1/);
  assert.match(withVersionFooter('تغییرات نسخه ۲.۳', announcementVersion({ slug: 'v2.3' })), /نسخه ربات: v2\.3/);
});

test('announcement preview and publish both use the draft historical version', async () => {
  const source = await readFile(new URL('../src/private.js', import.meta.url), 'utf8');
  assert.match(source, /withVersionFooter\(announcementBody\(draft\), announcementVersion\(draft\)\)/);
  assert.match(source, /withVersionFooter\(publicBody, announcementVersion\(draft\)\)/);
  assert.match(source, /announcement_history_v26_seeded/);
  assert.match(source, /listAnnouncementDrafts\(env\.DB, 10\)/);
  assert.match(source, /allDrafts\.slice\(0, 5\)/);
  assert.match(source, /Latest 5/);
});

test('v2.8.1 bilingual PDF consent is versioned, localized, and withdrawal requires typed confirmation', async () => {
  const policy = await readFile(new URL('../assets/rules-bilingual.html', import.meta.url), 'utf8');
  const privateSource = await readFile(new URL('../src/private.js', import.meta.url), 'utf8');
  const indexSource = await readFile(new URL('../src/index.js', import.meta.url), 'utf8');
  const bytes = rulesPdfBytes();
  assert.equal(String.fromCharCode(...bytes.slice(0, 5)), '%PDF-');
  assert.ok(policy.indexOf('ENGLISH VERSION') < policy.indexOf('نسخه فارسی'), 'English appears before Persian');
  assert.match(policy, /Your Telegram numeric user ID, first name, username and selected language/);
  assert.match(policy, /Your group memberships, group participation and interactions with bot features/);
  assert.match(policy, /Reports you submit, report history, streaks, quiz participation and results/);
  assert.match(policy, /Questions and answers from AI Support/);
  assert.match(policy, /up to <b>two years from the date they are created<\/b>/);
  assert.match(policy, /https:\/\/t\.me\/strengerlehrerchannel/);
  assert.match(privateSource, /replyWithDocument\(document/);
  assert.match(privateSource, /consent_version: RULES_VERSION/);
  assert.match(privateSource, /consented_at: consentedAt/);
  assert.match(privateSource, /text\.normalize\('NFKC'\)\.trim\(\) !== expected\.normalize\('NFKC'\)\.trim\(\)/);
  assert.match(indexSource, /hasCurrentConsent\(user\)/);
  assert.match(indexSource, /closeDueReportComprehensionQuizzes\(bot, env\.DB\)/);
  assert.equal((indexSource.match(/closeDueReportComprehensionQuizzes\(bot, env\.DB\)/g) || []).length, 2);
  assert.equal(RULES_VERSION, '2026-12-13-rules-1');
  for (const lang of ['en', 'de', 'fa']) {
    assert.ok(t(lang, 'rules_pdf_intro').length > 40);
    assert.ok(t(lang, 'rules_pdf_caption').length > 10);
    assert.ok(WITHDRAWAL_PHRASES[lang].length > 20);
  }
  assert.equal(hasCurrentConsent({ rules_ok: 1, consent_version: RULES_VERSION, consent_withdrawn_at: null }), true);
  assert.equal(hasCurrentConsent({ rules_ok: 1, consent_version: 'old', consent_withdrawn_at: null }), false);
  assert.equal(hasCurrentConsent({ rules_ok: 1, consent_version: RULES_VERSION, consent_withdrawn_at: 123 }), false);
  assert.deepEqual(Object.keys(LANGS).sort(), ['de', 'en', 'fa']);
});

test('v2.9 adds typed-answer storage to an existing comprehension table without deleting old answers', async () => {
  const D = sqliteD1();
  try {
    await D.prepare(`CREATE TABLE report_comprehension_answers (
      quiz_id INTEGER NOT NULL, user_id INTEGER NOT NULL, question_index INTEGER NOT NULL,
      selected_index INTEGER NOT NULL, is_correct INTEGER NOT NULL, created_at INTEGER NOT NULL,
      PRIMARY KEY (quiz_id, user_id, question_index)
    )`).run();
    await D.prepare(`INSERT INTO report_comprehension_answers
      (quiz_id,user_id,question_index,selected_index,is_correct,created_at)
      VALUES (1,2,0,1,1,100)`).run();
    await ensureSchema(D);
    const columns = (await D.prepare('PRAGMA table_info(report_comprehension_answers)').all()).results;
    assert.ok(columns.some(column => column.name === 'answer_text'));
    const old = await D.prepare('SELECT selected_index, answer_text FROM report_comprehension_answers WHERE quiz_id=1 AND user_id=2').first();
    assert.equal(old.selected_index, 1);
    assert.equal(old.answer_text, null);
  } finally { D.close(); }
});

test('v2.9 upgrades an already-open legacy comprehension quiz to typed answers on first open', async () => {
  const D = sqliteD1();
  try {
    await ensureSchema(D);
    const legacy = [0, 1, 2].map(i => ({
      question: `Frage ${i + 1}?`, options: ['A', 'B', 'C', 'D'], correct_index: 2,
    }));
    const quiz = await db.createReportComprehensionQuiz(D, {
      report_id: 650, chat_id: -100650, report_date: '2026-12-13', author_user_id: 1,
      questions: legacy, created_at: 100, closes_at: 9999999999,
    });
    const typed = legacy.map(question => ({
      question: question.question, expected_answer: question.options[question.correct_index], accepted_answers: [],
    }));
    await db.updateReportComprehensionQuestions(D, quiz.id, typed);
    const upgraded = await db.getReportComprehensionQuiz(D, quiz.id);
    const parsed = JSON.parse(upgraded.questions_json);
    assert.equal(parsed[0].expected_answer, 'C');
    assert.equal('options' in parsed[0], false);
  } finally { D.close(); }
});

test('v2.9 typed report comprehension stores answers, excludes the report author from the leaderboard, and closes at midnight', async () => {
  const D = sqliteD1();
  try {
    await ensureSchema(D);
    const now = Math.floor(Date.now() / 1000);
    const questions = [0, 1, 2].map(i => ({
      question: `Frage ${i + 1}?`, expected_answer: `Antwort ${i + 1}`,
      accepted_answers: [`Die Antwort ${i + 1}`],
    }));
    const quiz = await db.createReportComprehensionQuiz(D, {
      report_id: 501, chat_id: -100501, report_date: '2026-12-13', author_user_id: 1,
      questions, created_at: now - 60, closes_at: now - 1,
    });
    await db.setReportComprehensionQuizMessage(D, quiz.id, 9501);

    // The report author may answer, but must never appear in the public leaderboard.
    await db.startReportComprehensionSession(D, quiz.id, { user_id: 1, first_name: 'Report author' }, now - 50);
    for (let i = 0; i < 3; i++) {
      const result = await db.addReportComprehensionTextAnswer(D, quiz.id, 1, i, `Antwort ${i + 1}`, true, now - 40 + i);
      assert.equal(result.inserted, true);
    }
    const authorAnswers = await db.getReportComprehensionProgress(D, quiz.id, 1);
    assert.equal(authorAnswers[0].answer_text, 'Antwort 1');

    for (const [userId, name, correctCount] of [[11, 'Ada', 2], [22, 'Berta', 3]]) {
      await db.startReportComprehensionSession(D, quiz.id, { user_id: userId, first_name: name }, now - 50);
      for (let i = 0; i < 3; i++) {
        const result = await db.addReportComprehensionTextAnswer(D, quiz.id, userId, i,
          i < correctCount ? `Antwort ${i + 1}` : 'Falsche Antwort', i < correctCount, now - 40 + i);
        assert.equal(result.inserted, true);
      }
      const duplicate = await db.addReportComprehensionTextAnswer(D, quiz.id, userId, 0, 'Antwort 1', true, now);
      assert.equal(duplicate.inserted, false, 'a participant cannot answer the same question twice');
    }
    const leaderboard = await db.getReportComprehensionLeaderboard(D, quiz.id);
    assert.deepEqual(leaderboard.map(x => [x.display_name, Number(x.correct)]), [['Berta', 3], ['Ada', 2]]);
    assert.ok(!leaderboard.some(x => Number(x.user_id) === 1), 'the report author is excluded from the public leaderboard');

    const edits = [];
    const bot = { api: { editMessageText: async (...args) => { edits.push(args); return true; } } };
    assert.equal(await closeDueReportComprehensionQuizzes(bot, D), 1);
    assert.equal((await db.getReportComprehensionQuiz(D, quiz.id)).status, 'closed');
    assert.equal(edits.length, 1);
    assert.match(edits[0][2], /Berta.*3\/3 richtig/);
    assert.match(edits[0][2], /Ada.*2\/3 richtig/);
    assert.doesNotMatch(edits[0][2], /Report author/);
    assert.deepEqual(edits[0][3].reply_markup, { inline_keyboard: [] });
    assert.equal(await closeDueReportComprehensionQuizzes(bot, D), 0, 'a closed quiz is not edited repeatedly');
  } finally { D.close(); }
});

test('v2.8.1 active group members refresh retention timestamps and inactive ban history expires', async () => {
  const D = sqliteD1();
  try {
    await ensureSchema(D);
    const now = Math.floor(Date.now() / 1000);
    await db.registerGroup(D, -10055, 'A2');
    await db.addMember(D, -10055, 55, 'learner', '2020-01-01', 'Learner');
    await D.prepare('UPDATE members SET last_seen_at = ? WHERE chat_id = ? AND user_id = ?').bind(now - 3 * 86400, -10055, 55).run();
    assert.equal(await db.touchMemberLastSeen(D, -10055, 55, now), true);
    const member = await D.prepare('SELECT last_seen_at FROM members WHERE chat_id = ? AND user_id = ?').bind(-10055, 55).first();
    assert.equal(member.last_seen_at, now);
    assert.equal(await db.touchMemberLastSeen(D, -10055, 55, now + 60), false, 'writes are throttled to once per 24 hours');
    await db.banGroupMember(D, -10055, 77, 900, 'manual /kick');
    await D.prepare('UPDATE group_bans SET is_active = 0, created_at = ? WHERE chat_id = ? AND user_id = ?').bind(now - 731 * 86400, -10055, 77).run();
    await db.purgeExpiredPersonalRecords(D, now - 730 * 86400);
    assert.equal(await db.getGroupBan(D, -10055, 77), null, 'inactive ban history is purged at the retention ceiling');
  } finally { D.close(); }
});

test('v2.8.1 scheduled maintenance enforces the two-year ceiling for persistent personal logs', async () => {
  const D = sqliteD1();
  try {
    await ensureSchema(D);
    const now = Math.floor(Date.now() / 1000);
    const old = now - 731 * 86400;
    const recent = now - 30 * 86400;
    await db.addAiSupportLog(D, { user_id: 1, lang: 'en', question: 'old', answer: 'old', created_at: old });
    await db.addAiSupportLog(D, { user_id: 1, lang: 'en', question: 'recent', answer: 'recent', created_at: recent });
    await D.prepare("INSERT INTO analytics_events (event_name, user_id, properties, created_at) VALUES ('old', 1, '{}', ?), ('recent', 1, '{}', ?)")
      .bind(old, recent).run();
    await db.addGroqChatMessage(D, 1, 'user', 'current message');
    const history = await db.getGroqChatHistory(D, 1);
    history[0].timestamp = old * 1000;
    await db.setState(D, 0, 'groq_chat_1', JSON.stringify(history));
    await db.purgeExpiredPersonalRecords(D, now - 730 * 86400);
    const logs = await db.getAiSupportLogs(D, 10);
    assert.deepEqual(logs.map(x => x.question), ['recent']);
    const events = await D.prepare('SELECT event_name FROM analytics_events ORDER BY event_name').all();
    assert.deepEqual(events.results.map(x => x.event_name), ['recent']);
    assert.deepEqual(await db.getGroqChatHistory(D, 1), []);
  } finally { D.close(); }
});

test('v2.8 scheduled daily reports are isolated to registered Telegram groups, never channels', async () => {
  const D = sqliteD1();
  try {
    await ensureSchema(D);
    const today = logic.todayTehran();
    await db.registerGroup(D, -10001, 'Exclusive learning group');
    await db.addLevelGroup(D, -10001, 'EXCL');
    await db.addMember(D, -10001, 101, 'learner101', logic.lastDays(today)[0], 'Learner 101');
    // Give the exclusive-group learner a real multi-day streak. The channel
    // must not replace this group's roster or its report history in the grid.
    for (const [index, date] of logic.lastDays(today).slice(0, 5).entries()) {
      await db.saveReport(D, -10001, 101, date, `Mein Tagesbericht Nummer ${index} ist heute lang genug.`, `hash101-${index}`, new Date().toISOString(), 0, 501 + index);
    }

    // Reproduce the old bug: channel subscribers had been written as members and the channel
    // accidentally appeared in the generic groups/level_groups records.
    await db.registerGroup(D, -10002, 'Ankündigungen');
    await db.addLevelGroup(D, -10002, 'B1');
    await db.addMember(D, -10002, 202, 'channel_subscriber', today, 'Channel Subscriber');
    await db.setState(D, -10002, 'daily_status_ids', '[880,881]');
    await db.setState(D, -10002, 'daily_status_date', today);
    await db.setState(D, -10002, 'last_status', '879');

    const sent = [];
    const deleted = [];
    const unpinned = [];
    const bot = { api: {
      getChat: async id => id === '@announcements'
        ? { id: -10002, type: 'channel' }
        : Number(id) === -10001
          ? { id: -10001, type: 'supergroup' }
          : { id: Number(id), type: 'channel' },
      sendMessage: async (chatId, text) => { sent.push({ chatId, text }); return { message_id: 700 + sent.length }; },
      pinChatMessage: async () => true,
      deleteMessage: async (chatId, messageId) => { deleted.push([chatId, messageId]); return true; },
      unpinChatMessage: async (chatId, messageId) => { unpinned.push([chatId, messageId]); return true; },
      editMessageText: async () => true,
    } };

    const posted = await postDailyReports(bot, D, '@announcements');
    assert.deepEqual(posted, [-10001]);
    assert.deepEqual(sent.map(x => x.chatId), [-10001]);
    assert.match(sent[0].text, /🟢/);
    assert.ok((sent[0].text.match(/🟢/g) || []).length >= 5, 'the exclusive group member’s five-day report streak is preserved');
    assert.match(sent[0].text, /Learner 101/);
    assert.doesNotMatch(sent[0].text, /Channel Subscriber/);
    assert.equal((await db.getDailyReportGroups(D)).some(g => Number(g.chat_id) === -10002), false);
    assert.deepEqual(await db.getActiveMembers(D, -10002), []);
    assert.deepEqual(unpinned, [[-10002, 880]]);
    assert.deepEqual(deleted.filter(([chatId]) => chatId === -10002), [[-10002, 880], [-10002, 881], [-10002, 879]]);
    assert.equal(await db.getState(D, -10002, 'daily_status_ids'), null);
    assert.equal(await db.getState(D, -10002, 'daily_status_date'), null);
    assert.equal(await db.getState(D, -10002, 'last_status'), null);
    const event = await D.prepare("SELECT COUNT(*) AS n FROM analytics_events WHERE event_name = 'daily_status_published'").first();
    assert.equal(event.n, 1);
  } finally { D.close(); }
});


test('v2.8 stale announcement status IDs remain queued for cleanup if Telegram deletion fails', async () => {
  const D = sqliteD1();
  try {
    await ensureSchema(D);
    await db.registerGroup(D, -10003, 'Legacy announcement channel');
    await db.addLevelGroup(D, -10003, 'B1');
    await db.setState(D, -10003, 'daily_status_ids', '[990,991]');
    let failFirst = true;
    const bot = { api: {
      getChat: async () => ({ id: -10003, type: 'channel' }),
      unpinChatMessage: async () => true,
      deleteMessage: async (chatId, messageId) => {
        if (messageId === 990 && failFirst) throw new Error('not enough rights');
        return true;
      },
    } };
    await postDailyReports(bot, D, '@announcements');
    assert.equal(await db.getState(D, -10003, 'daily_status_ids'), '[990]');
    failFirst = false;
    await postDailyReports(bot, D, '@announcements');
    assert.equal(await db.getState(D, -10003, 'daily_status_ids'), null);
  } finally { D.close(); }
});

test('v2.8 chat_member updates cannot register Telegram channels as learning groups', async () => {
  const source = await readFile(new URL('../src/index.js', import.meta.url), 'utf8');
  const start = source.indexOf("bot.on('chat_member'");
  assert.ok(start >= 0);
  assert.match(source.slice(start, start + 500), /if \(!isGroup\(ctx\)\) return;/);
  const statusSource = await readFile(new URL('../src/status.js', import.meta.url), 'utf8');
  assert.match(statusSource, /getDailyReportGroups\(database\)/);
  assert.match(statusSource, /!\['group', 'supergroup'\]\.includes\(chat\?\.type\)/);
});

test('v2.8 permanent group bans prevent re-invites until an admin unbans', async () => {
  const D = sqliteD1();
  try {
    await ensureSchema(D);
    await db.registerGroup(D, -30001, 'B1 group');
    await db.addLevelGroup(D, -30001, 'B1');
    await db.upsertUser(D, 303, 'banned_user', 'Banned User');
    await db.updateUser(D, 303, { lang: 'en' });
    await db.addInvite(D, 'https://t.me/+banned-link', 303, -30001, 'B1', Date.now() + 3600000);
    await db.banGroupMember(D, -30001, 303, 900, 'manual /kick');
    assert.equal(await db.isGroupMemberBanned(D, -30001, 303), true);
    assert.equal((await seats.requestSeat({ api: {} }, { DB: D }, 303, 'B1')).status, 'banned');
    await db.enqueue(D, 303, 'B1', 1);
    await db.enqueue(D, 304, 'B1', 2);
    assert.equal((await db.peekQueueForGroup(D, 'B1', -30001)).user_id, 304, 'a banned queue entry cannot block eligible learners');

    const calls = [];
    const bot = { api: { revokeChatInviteLink: async (chatId, link) => calls.push([chatId, link]) } };
    await assert.rejects(seats.sendInvite(bot, { DB: D }, 303, 'B1', 'https://t.me/+banned-link'), /manually banned/);
    assert.deepEqual(calls, [[-30001, 'https://t.me/+banned-link']]);
    assert.equal((await db.getInvite(D, 'https://t.me/+banned-link')).status, 'revoked');

    assert.equal(await db.unbanGroupMember(D, -30001, 303, 900), true);
    assert.equal(await db.isGroupMemberBanned(D, -30001, 303), false);
    // The moderation record remains for audit after the active ban is lifted.
    assert.equal((await db.getGroupBan(D, -30001, 303)).is_active, 0);
  } finally { D.close(); }
});


test('v2.8 a group full of manually banned queue users does not block the next group at the same level', async () => {
  const D = sqliteD1();
  try {
    await ensureSchema(D);
    await db.registerGroup(D, -31001, 'First B1 group');
    await db.registerGroup(D, -31002, 'Second B1 group');
    await db.addLevelGroup(D, -31001, 'B1');
    await db.addLevelGroup(D, -31002, 'B1');
    await db.upsertUser(D, 310, 'banned', 'Banned');
    await db.upsertUser(D, 311, 'eligible', 'Eligible');
    await db.banGroupMember(D, -31001, 310, 900, 'manual /kick');
    await db.banGroupMember(D, -31001, 311, 900, 'manual /kick');
    await db.enqueue(D, 310, 'B1', 1);
    await db.enqueue(D, 311, 'B1', 2);
    assert.equal(await db.peekQueueForGroup(D, 'B1', -31001), null);
    assert.equal((await db.peekQueueForGroup(D, 'B1', -31002)).user_id, 310);

    const invites = [];
    let nextInvite = 0;
    const bot = { api: {
      getChatMemberCount: async () => 0,
      getChatAdministrators: async () => [],
      createChatInviteLink: async chatId => {
        const invite_link = `https://t.me/+group-${chatId}-${++nextInvite}`;
        invites.push({ chatId, invite_link });
        return { invite_link };
      },
      sendMessage: async (userId, text) => ({ message_id: userId }),
      deleteMessage: async () => true,
      revokeChatInviteLink: async () => true,
    } };
    await seats.fillSeats(bot, { DB: D, ADMIN_ID: '900' }, 'B1');
    assert.equal(invites.length, 2);
    assert.ok(invites.every(invite => invite.chatId === -31002), 'the next group receives users even when the first group has no eligible queue entries');
    assert.equal((await db.getQueueRow(D, 310)), null);
    assert.equal((await db.getQueueRow(D, 311)), null);
  } finally { D.close(); }
});

test('v2.8 German UI requires a separate Persian/English translation preference', async () => {
  const D = sqliteD1();
  try {
    await ensureSchema(D);
    await db.upsertUser(D, 404, 'de_user', 'Deutsch User');
    await db.updateUser(D, 404, { lang: 'de' });
    assert.equal(await db.getTranslationLang(D, 404), null);
    await db.updateUser(D, 404, { translation_lang: 'fa' });
    assert.equal(await db.getTranslationLang(D, 404), 'fa');
    // UI-language changes must not overwrite the separate translation choice.
    await db.updateUser(D, 404, { lang: 'en' });
    await db.updateUser(D, 404, { lang: 'de' });
    assert.equal(await db.getTranslationLang(D, 404), 'fa');

    const prompt = ai.revisionPrompt({ text: 'Ich lerne Deutsch.', level: 'A2', lang: 'de', translationLang: 'fa' });
    assert.match(prompt, /Explain the key mistakes in Deutsch/);
    assert.match(prompt, /Translate the revised German report faithfully into Persian/);
    const learning = await readFile(new URL('../src/learning.js', import.meta.url), 'utf8');
    assert.match(learning, /const translationLang = lang === 'de'[\s\S]*user\.translation_lang/);
    assert.match(learning, /ai\.translateMessageBoth\(env, source\.text\)/);
    assert.doesNotMatch(learning, /translation_language_required/);
  const privateSource = await readFile(new URL('../src/private.js', import.meta.url), 'utf8');
  assert.match(privateSource, /user\.lang === 'de' && !\['fa', 'en'\]\.includes\(user\.translation_lang\)/);
  } finally { D.close(); }
});

test('v2.8 FAQ has ten localized AI questions, a free-question button, and durable Q&A logging', async () => {
  for (const lang of ['en', 'de', 'fa']) assert.equal(BEGINNER_FAQ[lang].length, 10);
  assert.match(helpText('en'), /General commands/);
  assert.doesNotMatch(helpText('en'), /\/kick|\/unban/);
  assert.match(helpText('en', true), /\/kick/);
  assert.match(helpText('en', true), /\/unban/);

  const source = await readFile(new URL('../src/private.js', import.meta.url), 'utf8');
  assert.match(source, /new InlineKeyboard\(\)\.text\(t\(lang, 'b_ai_support'\), 'ai_support'\)\.row\(\)/);
  assert.match(source, /faqq:\$\{index\}/);
  assert.match(source, /bot\.callbackQuery\('faq:ask'/);
  assert.match(source, /answerSupportQuestion\(ctx, user, question, 'faq'\)/);
  assert.match(source, /question: text, answer, provider, feature/);
  assert.match(source, /Do not show/);
  assert.match(source, /ai_support_log_failed/);
  assert.equal(BEGINNER_FAQ_CONTEXT.length, 10);

  const D = sqliteD1();
  try {
    await ensureSchema(D);
    await db.addAiSupportLog(D, { user_id: 505, lang: 'fa', question: 'چطور وارد گروه شوم؟', answer: 'از منوی سطح گروه اقدام کنید.', feature: 'faq' });
    await db.addGroqChatMessage(D, 505, 'user', 'چطور وارد گروه شوم؟');
    await db.addGroqChatMessage(D, 505, 'assistant', 'از منوی سطح گروه اقدام کنید.');
    await db.logAnalyticsEvent(D, 'ai_support_exchange', { userId: 505, properties: { feature: 'faq' } });
    await ensureSchema({ ...D });
    const log = await db.getAiSupportLogs(D, 10);
    assert.equal(log[0].question, 'چطور وارد گروه شوم؟');
    assert.equal(log[0].answer, 'از منوی سطح گروه اقدام کنید.');
    assert.equal(log[0].feature, 'faq');
    assert.equal((await db.getGroqChatHistory(D, 505)).length, 2);
    assert.equal((await db.getAnalyticsEvents(D, 10))[0].event_name, 'ai_support_exchange');
  } finally { D.close(); }
});

test('v2.8 announcement section has three actions and drafts screen shows only five newest entries', async () => {
  const source = await readFile(new URL('../src/private.js', import.meta.url), 'utf8');
  const start = source.indexOf('async function showAnnouncementList');
  const end = source.indexOf('async function showAnnouncementDraftList', start);
  const menu = source.slice(start, end);
  assert.match(menu, /a:annnew/);
  assert.match(menu, /a:anndrafts/);
  assert.match(menu, /a:menu/);
  assert.equal((menu.match(/\.text\(/g) || []).length, 3);
  assert.match(source, /const drafts = allDrafts\.slice\(0, 5\)/);
  assert.doesNotMatch(source, /This screen does not delete older saved drafts/);
});

test('v2.8 dictionary, AI logs, bans and analytics survive additive schema initialization and are backed up', async () => {
  const D = sqliteD1();
  try {
    await ensureSchema(D);
    await db.upsertUser(D, 606, 'persist_user', 'Persist User');
    const wordId = await db.addDictionarySuggestion(D, 606, {
      word: 'Erfahrung', fa: 'تجربه', en: 'experience', de: 'Erlebnis',
      wrong_fa: ['الف', 'ب', 'پ'], wrong_en: ['trial', 'test', 'attempt'], wrong_de: ['Probe', 'Test', 'Versuch'],
    }, 123);
    await db.addAiSupportLog(D, { user_id: 606, lang: 'en', question: 'How do I join?', answer: 'Use the level menu.', feature: 'ai_support' });
    await db.banGroupMember(D, -600, 606, 900, 'manual');
    await db.logAnalyticsEvent(D, 'test_persistent_event', { userId: 606 });
    await ensureSchema({ ...D });

    assert.equal((await db.getDictionarySuggestion(D, wordId)).word, 'Erfahrung');
    assert.equal((await db.getAiSupportLogs(D, 10))[0].question, 'How do I join?');
    assert.equal(await db.isGroupMemberBanned(D, -600, 606), true);
    assert.equal((await db.getAnalyticsEvents(D, 10))[0].event_name, 'test_persistent_event');
    const backup = (await buildBackupSql(D)).sql;
    for (const table of ['dictionary_suggestions', 'ai_support_logs', 'group_bans', 'analytics_events']) {
      assert.match(backup, new RegExp(`INSERT INTO \\"?${table}\\"?`));
    }
  } finally { D.close(); }
});

test('v2.8 moderation commands are group-admin-only and default rules/labels are corrected', async () => {
  const source = await readFile(new URL('../src/index.js', import.meta.url), 'utf8');
  const kickStart = source.indexOf("bot.command('kick'");
  const unbanStart = source.indexOf("bot.chatType(['group', 'supergroup']).command('unban'", kickStart);
  const addGroupStart = source.indexOf("bot.command('addgroup'", unbanStart);
  const kickBlock = source.slice(kickStart, unbanStart);
  const unbanBlock = source.slice(unbanStart, addGroupStart);
  assert.match(kickBlock, /if \(!\(await isChatAdmin\(ctx\)\)\)/);
  assert.match(kickBlock, /ctx\.api\.banChatMember/);
  assert.doesNotMatch(kickBlock, /ctx\.api\.unbanChatMember/);
  assert.match(unbanBlock, /if \(!\(await isChatAdmin\(ctx\)\)\)/);
  assert.match(unbanBlock, /ctx\.api\.unbanChatMember/);

  const rules = t('en', 'rules');
  assert.match(rules, /Persian\/Arabic-script messages are automatically deleted/);
  assert.match(rules, /previous 30 days in the same group/);
  assert.match(rules, /default monthly missed-report limit is 5 days/);
  assert.match(rules, /Exclusive groups are exempt/);
  assert.equal(t('en', 'b_help_guide'), '📖 Command guide');
  assert.doesNotMatch(t('en', 'faq'), /saved in the database|reviewed by admins/i);
  const privateSource = await readFile(new URL('../src/private.js', import.meta.url), 'utf8');
  assert.match(privateSource, /addAiSupportLog\(env\.DB/);
});

test('v2.8.1 global bot bans and idempotent claims are durable and recover stale send claims', async () => {
  const D = sqliteD1();
  try {
    await ensureSchema(D);
    await db.setBotAccessBan(D, 4455, 900, 'global_access_ban');
    assert.equal(await db.isBotAccessBanned(D, 4455), true);
    assert.equal((await db.getBotAccessBan(D, 4455)).reason, 'global_access_ban');
    assert.equal(await db.clearBotAccessBan(D, 4455, 900), true);
    assert.equal(await db.isBotAccessBanned(D, 4455), false);

    const claims = await Promise.all(Array.from({ length: 12 }, () => db.claimState(D, 0, 'release_notice_once', `sending:${Math.floor(Date.now() / 1000)}`, 180)));
    assert.equal(claims.filter(Boolean).length, 1, 'only one concurrent worker can claim the notice');
    await db.setState(D, 0, 'release_notice_stale', 'sending:1');
    assert.equal(await db.claimState(D, 0, 'release_notice_stale', `sending:${Math.floor(Date.now() / 1000)}`, 1), true,
      'a crashed sending reservation can be reclaimed after its TTL');
  } finally { D.close(); }
});

test('v2.9 AI comprehension generator validates three German open-ended questions without options', async () => {
  const questions = [0, 1, 2].map(i => ({
    question: `Warum ging Person ${i + 1} nach Hause?`,
    expected_answer: 'Weil es spät war.',
    accepted_answers: ['Es war schon spät.'],
  }));
  const env = aiEnv({
    AI_PROVIDER_ORDER: 'cloudflare',
    AI: { run: async (_model, input) => {
      assert.match(input.messages[0].content, /OPEN-ENDED/);
      assert.doesNotMatch(input.messages[0].content, /\"options\"\\s*:|correct_index|four answer choices/);
      return { response: { questions } };
    } },
  });
  const result = await ai.generateComprehensionQuiz(env, 'Der Bericht beschreibt einen normalen Tag in Berlin.');
  assert.equal(result.questions.length, 3);
  assert.equal(result.questions[2].expected_answer, 'Weil es spät war.');
  assert.equal('options' in result.questions[0], false);
  assert.equal(result.provider, 'cloudflare');
});

test('v2.9 private comprehension UI uses typed answers instead of option buttons', async () => {
  const learning = await readFile(new URL('../src/learning.js', import.meta.url), 'utf8');
  assert.match(learning, /comprehension_answer_prompt/);
  assert.match(learning, /Comprehension answers are always typed/);
  assert.doesNotMatch(learning, /question\.options\.forEach/);
  assert.match(learning, /updateReportComprehensionQuestions/);
});

test('v2.9 typed comprehension grading accepts exact answers and semantically checks paraphrases', async () => {
  const question = { question: 'Warum ging er nach Hause?', expected_answer: 'Weil es spät war.', accepted_answers: [] };
  assert.equal((await ai.gradeComprehensionAnswer({}, question, 'Weil es spät war.')).correct, true);
  let calls = 0;
  const env = aiEnv({ AI_PROVIDER_ORDER: 'cloudflare', AI: { run: async () => {
    calls++;
    return { response: { correct: true, feedback: 'Gut umschrieben.' } };
  } } });
  const result = await ai.gradeComprehensionAnswer(env, question, 'Er ging nach Hause, da es schon spät geworden war.');
  assert.equal(result.correct, true);
  assert.equal(calls, 1);
});

test('v2.8.1 dictionary output preserves the entered word and displays Persian plus English', async () => {
  const learning = await readFile(new URL('../src/learning.js', import.meta.url), 'utf8');
  const translations = await readFile(new URL('../src/i18n.js', import.meta.url), 'utf8');
  assert.match(learning, /translation\.word = headword/);
  assert.match(learning, /dictionary_entry/);
  assert.match(translations, /🇩🇪 Original: <b>\{word\}<\/b>/);
  assert.match(translations, /🇮🇷 Persian: \{fa\}/);
  assert.match(translations, /🇬🇧 English: \{en\}/);
});

test('v2.8.1 every report, reminder and seat invite verifies the Telegram destination is a group', async () => {
  const learning = await readFile(new URL('../src/learning.js', import.meta.url), 'utf8');
  const seatsSource = await readFile(new URL('../src/seats.js', import.meta.url), 'utf8');
  assert.match(learning, /A stale v2\.7 channel membership must never become a report destination/);
  assert.match(learning, /getChat\(group\.chat_id\)/);
  assert.match(learning, /getChat\(group\.chat_id\)[\s\S]*?\['group', 'supergroup'\]/);
  assert.match(seatsSource, /getChat\(g\.chat_id\)[\s\S]*?\['group', 'supergroup'\]/);
  assert.match(seatsSource, /Skipping reminders for unverified chat/);
});

test('getUserGroup uses the same non-exclusive-first ordering as getUserGroups', async () => {
  const D = sqliteD1();
  try {
    await ensureSchema(D);
    await D.prepare("INSERT INTO groups (chat_id, title) VALUES (1, 'Exclusive'), (2, 'A2')").run();
    await D.prepare("INSERT INTO level_groups (chat_id, level, capacity, created_at) VALUES (1, 'EXCL', 10, '2026-01-01'), (2, 'A2', 10, '2026-01-02')").run();
    await D.prepare("INSERT INTO members (chat_id, user_id, username, joined_at) VALUES (1, 9001, 'student', '2026-01-01'), (2, 9001, 'student', '2026-01-01')").run();
    const groups = await db.getUserGroups(D, 9001);
    const selected = await db.getUserGroup(D, 9001);
    assert.equal(groups[0].level, 'A2');
    assert.equal(selected.level, groups[0].level);
  } finally { D.close(); }
});

test('canRequestLevel rejects only when the user is banned from every destination group', async () => {
  const D = sqliteD1();
  try {
    await ensureSchema(D);
    await D.prepare("INSERT INTO level_groups (chat_id, level, capacity, created_at) VALUES (11, 'B1', 10, '2026-01-01'), (12, 'B1', 10, '2026-01-02')").run();
    await D.prepare("INSERT INTO group_bans (chat_id, user_id, is_active, banned_by, reason, created_at) VALUES (11, 9002, 1, 1, 'test', 1)").run();
    const partiallyBanned = await seats.canRequestLevel({ DB: D }, 9002, 'B1');
    assert.deepEqual(partiallyBanned, { allowed: true, reason: null });
    await D.prepare("INSERT INTO group_bans (chat_id, user_id, is_active, banned_by, reason, created_at) VALUES (12, 9002, 1, 1, 'test', 1)").run();
    const fullyBanned = await seats.canRequestLevel({ DB: D }, 9002, 'B1');
    assert.deepEqual(fullyBanned, { allowed: false, reason: 'banned' });
  } finally { D.close(); }
});
