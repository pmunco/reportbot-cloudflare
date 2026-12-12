import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import * as ai from '../src/ai.js';
import * as db from '../src/db.js';
import * as seats from '../src/seats.js';
import { ensureSchema } from '../src/schema.js';
import * as logic from '../src/logic.js';
import { getMainMenuVisibility } from '../src/private.js';
import { buildDailyStatusText, refreshDailyStatus } from '../src/status.js';
import { normalizeWordSelectionInput } from '../src/learning.js';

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
test('native Cloudflare alone can revise reports and return object JSON', async () => {
  const env = { AI: { run: async (_model, input) => { assert.equal(input.response_format.type, 'json_object'); assert.equal('signal' in input, false); return {response:{revised:'Ich lerne Deutsch.',feedback:'Good',related:true}}; } } };
  assert.equal((await ai.reviseReport(env,{text:'Ich lernen Deutsch.',level:'A2',lang:'en'})).provider,'cloudflare');
});
test('plain-text FAQ and announcements respect FAQ override and do not request JSON', async () => {
  await mockFetch(async (url, opts) => { assert.match(url,/groq/); const body=JSON.parse(opts.body); assert.equal('response_format' in body,false); return openAI('Hallo!'); },async()=>{
    const env={GROQ_API_KEY:'fake',AI_FAQ_PROVIDER_ORDER:'groq',AI_PROVIDER_ORDER:'nvidia'};
    assert.equal((await ai.groqSupportChat(env,'de','A2',1,'Hallo',[],[],[])).response,'Hallo!');
    assert.equal((await ai.generateAnnouncement(env,'intro')).text,'Hallo!');
  });
});
test('translation extracts translated content and honors configured order', async () => {
  await mockFetch(async (url,opts)=>{assert.match(url,/groq/);assert.equal(JSON.parse(opts.body).response_format.type,'json_object');return openAI('{"translation":"Hello"}');},async()=>{
    assert.equal(await ai.translateMessage({GROQ_API_KEY:'fake',AI_PROVIDER_ORDER:'groq'},'Hallo','en'),'Hello');
  });
});
test('provider failover covers HTTP errors and semantically invalid JSON', async()=>{
  await mockFetch(async(url)=>url.includes('groq')?new Response('bad key',{status:401}):openAI('{"revised":""}'),async()=>{
    const env={AI_PROVIDER_ORDER:'groq,nvidia,cloudflare',GROQ_API_KEY:'fake',NVIDIA_API_KEY:'fake',AI:{run:async()=>({response:'{"revised":"Ich bin da."}'})}};
    assert.equal((await ai.reviseReport(env,{text:'Ich bin da.',level:'A2'})).provider,'cloudflare');
  });
});
test('JSON mode rejected by endpoint retries without response_format',async()=>{
  let calls=0;
  await mockFetch(async(url,opts)=>{calls++;return JSON.parse(opts.body).response_format?new Response('unsupported',{status:400}):openAI('{"theme":"Familie","prompt":"Wer?"}');},async()=>{
    assert.equal((await ai.makeTheme({GROQ_API_KEY:'fake'},'A2')).theme,'Familie');assert.equal(calls,2);
  });
});
test('native provider timeout fails over even if binding ignores cancellation',async()=>{
  const env={AI_PROVIDER_ORDER:'cloudflare,groq',AI:{run:()=>new Promise(()=>{})},GROQ_API_KEY:'fake'};
  await mockFetch(async()=>openAI('{"ok":true}'),async()=>{assert.equal((await ai.generateJson(env,'json',{timeoutMs:100,budgetMs:1000})).provider,'groq');});
});
test('empty response is rejected; unconfigured error is explicit',async()=>{
  await assert.rejects(ai.generateText({},'Hello'),/No AI provider configured/);
  await assert.rejects(ai.generateText({AI:{run:async()=>({})}},'Hello'),/cloudflare/);
});
test('dictionary malformed choices fall through to next provider',async()=>{
  const word={word:'Haus',fa:'خانه',en:'house',de:'Gebäude',wrong_fa:['الف','ب','پ'],wrong_en:['a','b','c'],wrong_de:['a','b','c']};
  await mockFetch(async()=>openAI('{"word":"Haus"}'),async()=>{
    const result=await ai.translateWord({AI_PROVIDER_ORDER:'groq,cloudflare',GROQ_API_KEY:'fake',AI:{run:async()=>({response:word})}},'Haus');assert.equal(result.en,'house');assert.equal(result.wrong_fa.length,3);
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
test('connection diagnostics reports configured and skipped providers without exposing keys',async()=>{
  const result=await ai.checkProviders({AI:{run:async()=>({response:{ok:true}})}});const cloudflare=result.findIndex(x=>x.startsWith('✅ cloudflare:'));const groq=result.findIndex(x=>x.startsWith('❌ groq:'));assert.ok(cloudflare>=0);assert.ok(groq>cloudflare);assert.ok(result[0].startsWith('✅ WORKING'));assert.ok(result.some(x=>x.startsWith('❌ NOT WORKING')));
});


test('current default model IDs are used for NVIDIA, Gemini and Cloudflare', async () => {
  await mockFetch(async (url, opts) => {
    const body = JSON.parse(opts.body);
    if (url.includes('integrate.api.nvidia.com')) {
      assert.equal(body.model, 'nvidia/nemotron-3.5-lightning-30b-a3b');
      return openAI('ok');
    }
    if (url.includes('generativelanguage.googleapis.com')) {
      assert.match(url, /models\/gemini-3\.5-flash-lite:generateContent/);
      return Response.json({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] });
    }
    throw new Error('unexpected URL');
  }, async () => {
    assert.equal((await ai.generateText({ NVIDIA_API_KEY: ' fake ', AI_PROVIDER_ORDER: 'nvidia' }, 'Hello')).text, 'ok');
    assert.equal((await ai.generateText({ GEMINI_API_KEY: 'fake', AI_PROVIDER_ORDER: 'gemini' }, 'Hello')).text, 'ok');
  });

  const result = await ai.generateJson({ AI: { run: async (model, input) => {
    assert.equal(model, '@cf/meta/llama-3.3-70b-instruct-fp8-fast');
    assert.equal(input.response_format.type, 'json_object');
    return { response: { ok: true } };
  } } }, 'Return JSON');
  assert.equal(result.data.ok, true);
});

test('provider diagnostics retain useful safe HTTP error details without exposing credentials', async () => {
  await mockFetch(async () => Response.json({
    error: { message: 'No endpoints found for model openrouter/free' }
  }, { status: 404 }), async () => {
    await assert.rejects(
      ai.generateText({ OPENROUTER_API_KEY: 'sk-test-secret-value', AI_PROVIDER_ORDER: 'openrouter' }, 'Hello'),
      /openrouter \[openrouter\/free\] HTTP 404: No endpoints found for model openrouter\/free/
    );
  });

  await mockFetch(async () => Response.json({
    error: { message: 'Invalid x-api-key: sk-test-secret-value' }
  }, { status: 401 }), async () => {
    await assert.rejects(
      ai.generateText({ ANTHROPIC_API_KEY: 'sk-test-secret-value', AI_PROVIDER_ORDER: 'anthropic' }, 'Hello'),
      /anthropic HTTP 401: ANTHROPIC_API_KEY was rejected/
    );
  });
});

test('Cloudflare inference errors and malformed response shapes are diagnosed clearly', async () => {
  await assert.rejects(
    ai.generateText({ AI: { run: async () => { throw new Error('Model not found: retired model'); } }, AI_PROVIDER_ORDER: 'cloudflare' }, 'Hello'),
    /cloudflare model @cf\/meta\/llama-3\.3-70b-instruct-fp8-fast inference failed: Model not found: retired model/
  );
  await assert.rejects(
    ai.generateText({ AI: { run: async () => ({ success: false, errors: [{ message: 'Model is unavailable' }] }) }, AI_PROVIDER_ORDER: 'cloudflare' }, 'Hello'),
    /cloudflare model @cf\/meta\/llama-3\.3-70b-instruct-fp8-fast inference failed: Model is unavailable/
  );
});


test('OpenRouter migrates the retired free model override to openrouter/free', async () => {
  await mockFetch(async (url, opts) => {
    assert.match(url, /openrouter\.ai\/api\/v1\/chat\/completions/);
    assert.equal(JSON.parse(opts.body).model, 'openrouter/free');
    assert.equal(JSON.parse(opts.body).response_format.type, 'json_object');
    return openAI('{"ok":true}');
  }, async () => {
    const result = await ai.generateJson({
      OPENROUTER_API_KEY: 'fake',
      OPENROUTER_MODEL: 'openai/gpt-oss-20b:free',
      AI_PROVIDER_ORDER: 'openrouter',
    }, 'Return JSON');
    assert.equal(result.provider, 'openrouter');
    assert.equal(result.data.ok, true);
  });
});

test('Anthropic uses the current Authorization header and API version', async () => {
  await mockFetch(async (url, opts) => {
    assert.equal(url, 'https://api.anthropic.com/v1/messages');
    assert.equal(opts.headers.Authorization, 'Bearer fake-anthropic-key');
    assert.equal(opts.headers['x-api-key'], undefined);
    assert.equal(opts.headers['anthropic-version'], '2026-10-21');
    return Response.json({ content: [{ type: 'text', text: 'ready' }] });
  }, async () => {
    const result = await ai.generateText({
      ANTHROPIC_API_KEY: 'fake-anthropic-key',
      AI_PROVIDER_ORDER: 'anthropic',
    }, 'Hello');
    assert.equal(result.text, 'ready');
  });
});

test('NVIDIA uses the current NIM model ID', async () => {
  await mockFetch(async (url, opts) => {
    assert.equal(url, 'https://integrate.api.nvidia.com/v1/chat/completions');
    assert.equal(JSON.parse(opts.body).model, 'nvidia/nemotron-3.5-lightning-30b-a3b');
    return openAI('ready');
  }, async () => {
    const result = await ai.generateText({
      NVIDIA_API_KEY: 'fake',
      AI_PROVIDER_ORDER: 'nvidia',
    }, 'Hello');
    assert.equal(result.text, 'ready');
  });
});

test('AI diagnostics sort successful providers above failures and unconfigured providers', async () => {
  await mockFetch(async (url, opts) => {
    if (url.includes('groq.com')) return openAI('{"ok":true}');
    if (url.includes('integrate.api.nvidia.com')) {
      return Response.json({ error: { message: 'Model is retired' } }, { status: 410 });
    }
    if (url.includes('openrouter.ai')) return openAI('{"ok":true}');
    throw new Error(`Unexpected provider URL: ${url}`);
  }, async () => {
    const result = await ai.checkProviders({
      GROQ_API_KEY: 'fake',
      NVIDIA_API_KEY: 'fake',
      OPENROUTER_API_KEY: 'fake',
      AI_PROVIDER_ORDER: 'groq,nvidia,openrouter',
    });
    const firstFailed = result.findIndex(line => line.startsWith('❌ '));
    const firstUnconfigured = result.findIndex(line => line.startsWith('❌ ') && line.includes(': not configured'));
    const groq = result.findIndex(line => line.startsWith('✅ groq:'));
    const openrouter = result.findIndex(line => line.startsWith('✅ openrouter:'));
    const nvidia = result.findIndex(line => line.startsWith('❌ nvidia:'));
    assert.ok(groq > 0 && openrouter > 0);
    assert.ok(groq < firstFailed && openrouter < firstFailed);
    assert.ok(nvidia >= firstFailed);
    assert.ok(firstUnconfigured > nvidia);
    assert.ok(result[0].startsWith('✅ WORKING (2)'));
  });
});


test('NVIDIA migrates the retired v2 model override to the active default', async () => {
  await mockFetch(async (url, opts) => {
    assert.equal(url, 'https://integrate.api.nvidia.com/v1/chat/completions');
    assert.equal(JSON.parse(opts.body).model, 'nvidia/nemotron-3.5-lightning-30b-a3b');
    return openAI('ready');
  }, async () => {
    const result = await ai.generateText({
      NVIDIA_API_KEY: 'fake',
      NVIDIA_MODEL: 'nvidia/nemotron-3-nano-30b-a3b',
      AI_PROVIDER_ORDER: 'nvidia',
    }, 'Hello');
    assert.equal(result.text, 'ready');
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
      drafts: [{ slug: 'intro', text: '**سلام!**\n- به استراوژه خوش آمدید' }]
    }));
  }, async () => {
    const result = await ai.generateAnnouncementDrafts(
      { GROQ_API_KEY: 'fake' },
      [{ slug: 'intro', title: 'Intro', source: 'Welcome users.' }]
    );
    assert.equal(result.provider, 'groq');
    assert.equal(result.drafts[0].text, '<b>سلام!</b>\n• به استراوژه خوش آمدید');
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
    assert.match(delivered[0].text, /ربات به‌روزرسانی شد/);
    assert.match(delivered[0].text, /\/start/);
    assert.match(delivered[1].text, /bot has been updated/);
    assert.match(delivered[2].text, /Bot wurde aktualisiert/);
    const notice = await db.getDeploymentNotice(D, 'version-2026-12-12');
    assert.equal(notice.status, 'done');
    // A second cron tick for the same Worker version must not send duplicate notices.
    await seats.deliveryTick(bot, env);
    assert.equal(delivered.length, 3);
  } finally { D.close(); }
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
    const result = await ai.reviseReport({ GROQ_API_KEY: 'fake', AI_PROVIDER_ORDER: 'groq' }, {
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
    const result = await ai.translateWords({ GROQ_API_KEY: 'fake', AI_PROVIDER_ORDER: 'groq' }, ['die Entscheidung']);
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
  assert.match(learning, /<pre>\$\{escHtml\(draft\.revised\)\}<\/pre>/);
  assert.match(learning, /length >= limit && translationReady/);
  assert.match(learning, /if \(lang !== 'de' && !String\(draft\.translation/);
  assert.match(learning, /bot\.callbackQuery\('r:translate'/);
  assert.match(learning, /report_words_/);
  assert.doesNotMatch(learning, /sendVocabularyToAdmin/);
});

test('AI Support logs are exported through an admin-only CSV action', async () => {
  const fs = await import('node:fs/promises');
  const source = await fs.readFile(new URL('../src/private.js', import.meta.url), 'utf8');
  assert.match(source, /db\.addAiSupportLog/);
  assert.match(source, /Download AI Q&A Logs/);
  assert.match(source, /new InputFile\(bytes,/);
});


test('word-selection parser accepts Persian and Arabic digits and separators', () => {
  assert.deepEqual(normalizeWordSelectionInput('۱،۳'), ['1', '3']);
  assert.deepEqual(normalizeWordSelectionInput('٢;٤'), ['2', '4']);
  assert.deepEqual(normalizeWordSelectionInput('1 3'), ['1', '3']);
  assert.deepEqual(normalizeWordSelectionInput('2, die Entscheidung'), ['2', 'die Entscheidung']);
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
  assert.match(start[1], /const prompt = `\$\{themeText\}\\n\\n\$\{t\(lang, 'report_ask'\)\}`/);
});

test('v2.4.1 mandatory channel onboarding is bilingual in English and Persian', async () => {
  const privateSource = await readFile(new URL('../src/private.js', import.meta.url), 'utf8');
  const i18n = await readFile(new URL('../src/i18n.js', import.meta.url), 'utf8');
  assert.match(privateSource, /t\(user\.lang, 'channel_join_bilingual'\)/);
  assert.match(privateSource, /t\(user\.lang, 'channel_not_joined_bilingual'\)/);
  assert.match(i18n, /channel_join_bilingual:[\s\S]*?Join our announcements channel[\s\S]*?برای استفاده از ربات/);
  assert.match(i18n, /channel_not_joined_bilingual:[\s\S]*?You have not joined[\s\S]*?هنوز عضو کانال/);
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
