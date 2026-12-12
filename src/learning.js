import { InlineKeyboard } from 'grammy';
import { DateTime } from 'luxon';
import * as db from './db.js';
import * as logic from './logic.js';
import * as ai from './ai.js';
import { t } from './i18n.js';
import { nowSec } from './seats.js';

const DRAFT_TTL = 30 * 60;
const MAX_DRAFT = 3500;

export function shuffledOptions(correct, wrong, seed = 0) {
  const items = [correct, ...wrong];
  // Deterministic Fisher-Yates shuffle using seed
  let s = seed;
  for (let i = items.length - 1; i > 0; i--) {
    s = (s * 1664525 + 1013904223) >>> 0; // LCG
    const j = s % (i + 1);
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

// German effort validation by level
const GERMAN_THRESHOLDS = {
  A2: 0,      // A2: 0% - native language OK
  EXCL: 0,    // Exclusive: 0% - native language OK
  B1: 0.30,   // B1: 30% German words minimum
  B2C1: 0.60, // B2/C1: 60% German words minimum
};

// Common German words and patterns for detection
const GERMAN_INDICATORS = [
  // Articles
  'der', 'die', 'das', 'den', 'dem', 'des', 'ein', 'eine', 'einer', 'eines', 'einem', 'einen',
  // Common verbs
  'ich', 'du', 'er', 'sie', 'es', 'wir', 'ihr', 'Sie', 'bin', 'bist', 'ist', 'sind', 'war', 'warst', 'waren',
  'habe', 'hast', 'hat', 'haben', 'hatte', 'hattest', 'hatten',
  'werde', 'wirst', 'wird', 'werden', 'wurde', 'wurdest', 'wurden',
  'kann', 'kannst', 'können', 'konnte', 'konntest', 'konnten',
  'muss', 'musst', 'müssen', 'musste', 'musstest', 'mussten',
  'will', 'willst', 'wollen', 'wollte', 'wolltest', 'wollten',
  'soll', 'sollst', 'sollen', 'sollte', 'solltest', 'sollten',
  'gehe', 'gehst', 'geht', 'gehen', 'ging', 'gingst', 'gingen',
  'komme', 'kommst', 'kommt', 'kommen', 'kam', 'kamst', 'kamen',
  'mache', 'machst', 'macht', 'machen', 'machte', 'machtest', 'machten',
  'sehe', 'siehst', 'sieht', 'sehen', 'sah', 'saht', 'sahen',
  'lese', 'liest', 'liest', 'lesen', 'las', 'last', 'lasen',
  'schreibe', 'schreibst', 'schreibt', 'schreiben', 'schrieb', 'schriebst', 'schrieben',
  'lerne', 'lernst', 'lernt', 'lernen', 'lernte', 'lerntest', 'lernten',
  'verstehe', 'verstehst', 'versteht', 'verstehen', 'verstand', 'verstandest', 'verstanden',
  'sage', 'sagst', 'sagt', 'sagen', 'sagte', 'sagtest', 'sagten',
  'frage', 'fragst', 'fragt', 'fragen', 'fragte', 'fragtest', 'fragten',
  'antworte', 'antwortest', 'antwortet', 'antworten', 'antwortete', 'antwortetest', 'antworteten',
  // Common adjectives
  'gut', 'schlecht', 'groß', 'klein', 'neu', 'alt', 'schön', 'hässlich', 'einfach', 'schwierig',
  'wichtig', 'interessant', 'langweilig', 'müde', 'wach', 'glücklich', 'traurig',
  // Common nouns
  'haus', 'schule', 'arbeit', 'buch', 'zeit', 'tag', 'nacht', 'woche', 'monat', 'jahr',
  'mann', 'frau', 'kind', 'freund', 'freundin', 'familie', 'eltern', 'mutter', 'vater',
  'auto', 'bus', 'zug', 'flugzeug', 'fahrrad', 'straße', 'stadt', 'land',
  'essen', 'trinken', 'wasser', 'brot', 'käse', 'fleisch', 'obst', 'gemüse',
  // Common adverbs/prepositions
  'und', 'oder', 'aber', 'denn', 'weil', 'dass', 'wenn', 'als', 'wie', 'wo', 'wann', 'warum',
  'in', 'auf', 'unter', 'über', 'neben', 'hinter', 'vor', 'zwischen', 'bei', 'zu', 'von', 'für',
  'mit', 'ohne', 'durch', 'gegen', 'um', 'an', 'am', 'im', 'vom', 'zum', 'zur',
  'ich', 'mich', 'mir', 'du', 'dich', 'dir', 'er', 'ihn', 'ihm', 'sie', 'ihr', 'ihnen',
  'wir', 'uns', 'ihr', 'euch', 'Sie', 'Ihnen',
  // German-specific characters
  'ä', 'ö', 'ü', 'ß'
];

function getGermanThreshold(level) {
  return GERMAN_THRESHOLDS[level] ?? 0.30; // Default to B1 threshold
}

function calculateGermanRatio(text) {
  if (!text || text.trim().length === 0) return 0;
  
  // Clean text: remove punctuation, numbers, URLs
  const cleanText = text
    .toLowerCase()
    .replace(/[.,!?;:()\[\]{}"'\/\\|@#$%^&*_+=~`<>\-]/g, ' ')
    .replace(/\d+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  
  if (!cleanText) return 0;
  
  const words = cleanText.split(/\s+/).filter(w => w.length > 1);
  if (words.length === 0) return 0;
  
  let germanCount = 0;
  for (const word of words) {
    // Check exact matches
    if (GERMAN_INDICATORS.includes(word)) {
      germanCount++;
      continue;
    }
    // Check for German character patterns (umlauts, ß)
    if (/[äöüß]/.test(word)) {
      germanCount++;
      continue;
    }
    // Check common German word endings
    if (word.length > 3 && (
      word.endsWith('ung') || word.endsWith('heit') || word.endsWith('keit') ||
      word.endsWith('schaft') || word.endsWith('lich') || word.endsWith('bar') ||
      word.endsWith('los') || word.endsWith('sam') || word.endsWith('haft') ||
      word.endsWith('en') && word.length > 4 || // common verb endings
      word.endsWith('er') && word.length > 3 || // common noun endings
      word.endsWith('e') && word.length > 3 && /[bcdfghjklmnpqrstvwxyz]e$/.test(word)
    )) {
      germanCount++;
      continue;
    }
    // Check for capitalized nouns (German capitalizes all nouns)
    if (/^[A-ZÄÖÜ][a-zäöüß]+$/.test(word) && word.length > 2) {
      germanCount++;
      continue;
    }
  }
  
  return germanCount / words.length;
}

export function validateGermanEffort(text, level) {
  const threshold = getGermanThreshold(level);
  const ratio = calculateGermanRatio(text);
  return { valid: ratio >= threshold, ratio, threshold };
}

export function registerLearning(bot, env, helpers) {
  const { gate, show, showMenu, isAdmin } = helpers;
  const guarded = (fn) => async (ctx) => {
    await ctx.answerCallbackQuery?.().catch(() => {});
    const user = await gate(ctx);
    if (user) return fn(ctx, user, user.lang);
  };
  const current = async (userId) => {
    const draft = await db.getDraft(env.DB, userId);
    if (!draft) return null;
    if (nowSec() - draft.updated_at > DRAFT_TTL) {
      await db.deleteDraft(env.DB, userId);
      return null;
    }
    return draft;
  };
  const setMode = (userId, mode) => db.setState(env.DB, 0, `report_mode_${userId}`, mode);
  const clearMode = (userId) => db.delState(env.DB, 0, `report_mode_${userId}`);

  async function start(ctx, user, lang) {
    const group = await db.getUserGroup(env.DB, user.user_id);
    if (!group) return show(ctx, t(lang, 'report_no_group'), helpers.backKb(lang));
    const existing = await db.findReportId(env.DB, group.chat_id, user.user_id, logic.todayTehran());
    if (existing) return show(ctx, t(lang, 'report_already'), helpers.backKb(lang));
    await db.deleteDraft(env.DB, user.user_id);
    await Promise.all(['ai_support_', 'support_'].map(prefix => db.delState(env.DB, 0, prefix + user.user_id)));
    await setMode(user.user_id, 'draft');
    return show(ctx, t(lang, 'report_ask'), new InlineKeyboard().text(t(lang, 'b_cancel'), 'r:cancel'));
  }

  bot.command('report', async (ctx) => {
    if (ctx.chat.type !== 'private') return helpers.dmThenNote(ctx, 'de', (api) => api.sendMessage(ctx.from.id, t('de', 'report_start_hint')));
    const user = await gate(ctx);
    if (user) return start(ctx, user, user.lang);
  });
  bot.callbackQuery('report', guarded(start));
  bot.callbackQuery('theme', guarded(async (ctx, user, lang) => {
    const group = await db.getUserGroup(env.DB, user.user_id);
    if (!group) return show(ctx, t(lang, 'report_no_group'), helpers.backKb(lang));
    const theme = await db.getTheme(env.DB, group.chat_id, logic.todayTehran());
    return show(ctx, theme ? t(lang, 'theme_current', { theme: theme.theme, prompt: theme.prompt }) : t(lang, 'theme_none'), helpers.backKb(lang));
  }));

  async function showTheme(ctx, user, lang) {
    const group = await db.getUserGroup(env.DB, user.user_id);
    if (!group) return show(ctx, t(lang, 'report_no_group'), helpers.backKb(lang));
    const theme = await db.getTheme(env.DB, group.chat_id, logic.todayTehran());
    return show(ctx, theme ? t(lang, 'theme_current', { theme: theme.theme, prompt: theme.prompt }) : t(lang, 'theme_none'), helpers.backKb(lang));
  }

  function previewKeyboard(lang) {
    return new InlineKeyboard()
      .text(t(lang, 'b_confirm_report'), 'r:confirm').row()
      .text(t(lang, 'b_revise_report'), 'r:revise').text(t(lang, 'b_edit_report'), 'r:edit').row()
      .text(t(lang, 'b_discard_report'), 'r:cancel');
  }

  async function showPreview(ctx, draft, lang) {
    let explanations = [];
    try { explanations = JSON.parse(draft.explanations || '[]'); } catch {}
    const text = t(lang, 'report_preview', {
      text: draft.revised, feedback: (draft.feedback || t(lang, 'report_no_feedback')).slice(0, 350),
      theme: draft.related ? t(lang, 'report_theme_yes') : t(lang, 'report_theme_no'), explanations: '',
    });
    // Keep the entire report visible and send long explanations separately.
    const chunks = logic.splitMessage(text);
    if (ctx.callbackQuery && chunks.length === 1) {
      try { await ctx.editMessageText(text, { reply_markup: previewKeyboard(lang) }); }
      catch { await ctx.reply(text, { reply_markup: previewKeyboard(lang) }); }
    } else {
      for (let i = 0; i < chunks.length; i++) await ctx.reply(chunks[i], i === chunks.length - 1 ? { reply_markup: previewKeyboard(lang) } : {});
    }
    if (Array.isArray(explanations) && explanations.length) {
      const details = explanations.map((e, i) => `${i+1}. ${e.error || ''} → ${e.correction || ''}\n${e.explanation || ''}`).join('\n\n');
      for (const part of logic.splitMessage('📖 ' + details)) await ctx.reply(part);
    }
  }

  async function revise(ctx, user, lang, original, instructions = '') {
    const group = await db.getUserGroup(env.DB, user.user_id);
    if (!group) { await clearMode(user.user_id); return show(ctx, t(lang, 'report_no_group'), helpers.backKb(lang)); }
    const theme = await db.getTheme(env.DB, group.chat_id, logic.todayTehran());
    await ctx.reply(t(lang, 'report_working'));
    const result = await ai.reviseReport(env, { text: original, level: group.level, lang, theme: theme?.theme, instructions });
    const ts = nowSec();
    const draft = { user_id: user.user_id, chat_id: group.chat_id, date: logic.todayTehran(), original,
      revised: result.text, feedback: result.feedback, related: result.related ? 1 : 0, stage: 'preview', 
      explanations: JSON.stringify(result.explanations || []),
      vocabulary: JSON.stringify(result.vocabulary || []),
      created_at: ts, updated_at: ts };
    await db.saveDraft(env.DB, draft);
    await clearMode(user.user_id);
    
    await showPreview(ctx, draft, lang);
    // Send vocabulary suggestions to admin for confirmation (grouped by level)
    if (result.vocabulary && result.vocabulary.length > 0) {
      try { await sendVocabularyToAdmin(env, bot, group.level, result.vocabulary, user.user_id, original); }
      catch (e) { console.error('Vocabulary notification failed', e?.message || e); }
    }
    
  }

  async function sendVocabularyToAdmin(env, bot, level, vocabulary, userId, originalText) {
    const levelGroup = level === 'EXCL' ? 'EXCL' : level;
    const adminIds = helpers.adminIds();
    if (adminIds.length === 0) return;
    
    for (const vocab of vocabulary) {
      const suggestion = {
        german: vocab.german,
        meaning_fa: vocab.meaning_fa,
        meaning_en: vocab.meaning_en,
        meaning_de: vocab.meaning_de,
        context: vocab.context,
        level: levelGroup,
        user_id: userId,
        original_text: originalText.slice(0, 200)
      };
      
      const suggestionId = await db.addVocabSuggestion(env.DB, suggestion);
      
      const kb = new InlineKeyboard()
        .text('✅ Approve', `a:vocab:approve:${suggestionId}`)
        .text('❌ Reject', `a:vocab:reject:${suggestionId}`);
      
      const msg = `📚 New vocabulary suggestion (${levelGroup})\n\n` +
        `German: ${vocab.german}\n` +
        `🇮🇷 Persian: ${vocab.meaning_fa}\n` +
        `🇬🇧 English: ${vocab.meaning_en}\n` +
        `🇩🇪 German: ${vocab.meaning_de}\n` +
        `Context: ${vocab.context}\n\n` +
        `From user ${userId}`;
      
      for (const adminId of adminIds) {
        try {
          await bot.api.sendMessage(adminId, msg, { reply_markup: kb });
        } catch (e) {
          console.error('vocab admin notification failed', adminId, e);
        }
      }
    }
  }

  bot.callbackQuery('r:revise', guarded(async (ctx, user, lang) => {
    const draft = await current(user.user_id);
    if (!draft) return show(ctx, t(lang, 'report_expired'), helpers.backKb(lang));
    await setMode(user.user_id, 'revise');
    return show(ctx, t(lang, 'report_revise_ask'), new InlineKeyboard().text(t(lang, 'b_cancel'), 'r:back'));
  }));
  bot.callbackQuery('r:edit', guarded(async (ctx, user, lang) => {
    const draft = await current(user.user_id);
    if (!draft) return show(ctx, t(lang, 'report_expired'), helpers.backKb(lang));
    await setMode(user.user_id, 'edit');
    return show(ctx, t(lang, 'report_edit_ask'), new InlineKeyboard().text(t(lang, 'b_cancel'), 'r:back'));
  }));
  bot.callbackQuery('r:back', guarded(async (ctx, user, lang) => {
    await clearMode(user.user_id);
    const draft = await current(user.user_id);
    if (draft) return showPreview(ctx, draft, lang);
    return showMenu(ctx, user);
  }));
  bot.callbackQuery('r:cancel', guarded(async (ctx, user, lang) => {
    await db.deleteDraft(env.DB, user.user_id);
    await clearMode(user.user_id);
    return showMenu(ctx, user, t(lang, 'report_discarded'));
  }));

  async function quizEligible(user) {
    if (isAdmin(user.user_id)) return true;
    const group = await db.getUserGroup(env.DB, user.user_id);
    if (!group) return false;
    const since = DateTime.fromISO(logic.todayTehran()).minus({ days: 120 }).toISODate();
    const [reports, excuses] = await Promise.all([
      db.getUserReports(env.DB, group.chat_id, user.user_id, since),
      db.getUserExcuses(env.DB, group.chat_id, user.user_id, since),
    ]);
    return logic.currentStreak(reports.map((x) => x.date), excuses.map((x) => x.date), logic.todayTehran()) >= 7;
  }

  async function sendQuiz(ctx, user, lang) {
    const dailyLimit = Number(await db.getState(env.DB, 0, 'quiz_daily_limit') ?? 1);
    if (await db.countQuizAnswersToday(env.DB, user.user_id, logic.todayTehran()) >= dailyLimit) return false;
    let q = await db.getPendingQuiz(env.DB, user.user_id);
    if (!q) {
      const word = await db.getRandomApprovedWord(env.DB);
      if (!word || !(await quizEligible(user))) return false;
      const wrong = JSON.parse(word[`wrong_${lang}`] || word.wrong_en);
      const options = shuffledOptions(word[`meaning_${lang}`] || word.meaning_en, wrong, q?.id || word.id);
      q = { id: await db.addQuizQuestion(env.DB, { suggestion_id: word.id, user_id: user.user_id,
        word: word.word, correct: word[`meaning_${lang}`] || word.meaning_en, options, lang, created_at: nowSec() }), options, word: word.word };
    }
    const kb = new InlineKeyboard();
    const options = Array.isArray(q.options) ? q.options : JSON.parse(q.options);
    options.forEach((option, i) => kb.text(option.slice(0, 55), `q:${q.id}:${i}`).row());
    await ctx.reply(t(lang, 'quiz_question', { word: q.word }), { reply_markup: kb });
    return true;
  }

  bot.callbackQuery(/^q:(\d+):(\d)$/, async (ctx) => {
    const q = await db.getQuizQuestion(env.DB, Number(ctx.match[1]));
    if (!q || q.user_id !== ctx.from.id || q.status !== 'pending') return ctx.answerCallbackQuery(t('en', 'quiz_expired'));
    const options = JSON.parse(q.options);
    const selected = options[Number(ctx.match[2])];
    if (typeof selected !== 'string') return ctx.answerCallbackQuery('Invalid option');
    const correct = selected === q.correct;
    const recorded = await db.answerQuiz(env.DB, q.id, ctx.from.id, selected, correct, nowSec());
    const lang = await db.getLang(env.DB, ctx.from.id);
    await ctx.answerCallbackQuery(t(lang, correct ? 'quiz_correct_short' : 'quiz_wrong_short'));
    await ctx.editMessageReplyMarkup().catch(() => {});
    await ctx.reply(t(lang, correct ? 'quiz_correct' : 'quiz_wrong', { answer: q.correct }));
    if (recorded) await publish(ctx, q.user_id, lang);
  });

  bot.callbackQuery('r:confirm', guarded(async (ctx, user, lang) => {
    const draft = await current(user.user_id);
    if (!draft) return show(ctx, t(lang, 'report_expired'), helpers.backKb(lang));
    if (await db.findReportId(env.DB, draft.chat_id, user.user_id, logic.todayTehran())) {
      await db.deleteDraft(env.DB, user.user_id);
      return showMenu(ctx, user, t(lang, 'report_already'));
    }
    if (await sendQuiz(ctx, user, lang)) {
      await db.setDraftStage(env.DB, user.user_id, 'quiz');
      await ctx.editMessageReplyMarkup().catch(() => {});
      return;
    }
    return publish(ctx, user.user_id, lang);
  }));

  async function publish(ctx, userId, lang) {
    const draft = await current(userId);
    if (!draft) return ctx.reply(t(lang, 'report_expired'));
    const group = await db.getUserGroup(env.DB, userId);
    if (!group || group.chat_id !== draft.chat_id) return ctx.reply(t(lang, 'report_no_group'));
    if (draft.date !== logic.todayTehran()) { await db.deleteDraft(env.DB, userId); return ctx.reply(t(lang, 'report_expired')); }
    const limit = await db.getSettings(env.DB, draft.chat_id);
    if (draft.revised.length < limit) return ctx.reply(t(lang, 'report_short', { limit, length: draft.revised.length }));
    const hash = logic.textHash(draft.revised);
    const since = DateTime.now().setZone(logic.TEHRAN).minus({ days: 30 }).toISODate();
    if (await db.isCopy(env.DB, draft.chat_id, hash, since, userId, draft.date)) return ctx.reply(t(lang, 'report_copy'));
    if (await db.findReportId(env.DB, draft.chat_id, userId, draft.date)) return ctx.reply(t(lang, 'report_already'));

    let sent;
    try {
      sent = await bot.api.sendMessage(draft.chat_id, draft.revised);
    } catch (err) {
      console.error('Failed to send report to chat', draft.chat_id, err?.description || err);
      return ctx.reply(t(lang, 'ai_unavailable'));
    }
    let saved = false;
    try { saved = await db.saveReport(env.DB, draft.chat_id, userId, draft.date, draft.revised, hash,
      new Date().toISOString(), draft.related ? 10 : 0, sent.message_id); }
    finally {
      if (!saved) await bot.api.deleteMessage(draft.chat_id, sent.message_id).catch(() => {});
    }
    if (!saved) return ctx.reply(t(lang, 'report_already'));
    await db.deleteDraft(env.DB, userId);
    await clearMode(userId);
    return ctx.reply(t(lang, 'report_sent', { group: group.title || group.chat_id,
      bonus: draft.related ? t(lang, 'report_bonus') : '' }));
  }

  bot.command('dictionary', async (ctx) => {
    if (!ctx.from) return;
    const u = await db.upsertUser(env.DB, ctx.from.id, ctx.from.username || null, ctx.from.first_name || null)
      .then(() => db.getUser(env.DB, ctx.from.id));
    const lang = u?.lang || 'en';
    let word = String(ctx.match || '').trim();
    if (ctx.message.reply_to_message) word = ctx.message.reply_to_message.text || ctx.message.reply_to_message.caption || word;
    if (!word) return ctx.reply(t(lang, 'dictionary_usage'));
    if (word.length > 120) return ctx.reply(t(lang, 'dictionary_too_long'));
    await ctx.reply(t(lang, 'dictionary_working'));
    try {
      const translation = await ai.translateWord(env, word);
      const id = await db.addDictionarySuggestion(env.DB, ctx.from.id, translation, nowSec());
      const kb = new InlineKeyboard().text('✅ Approve', `a:dy:${id}`).text('❌ Reject', `a:dx:${id}`);
      for (const adminId of helpers.adminIds()) {
        try { await bot.api.sendMessage(adminId, `📚 Dictionary suggestion #${id}\n${translation.word}\n\n🇮🇷 ${translation.fa}\n🇬🇧 ${translation.en}\n🇩🇪 ${translation.de}`, { reply_markup: kb }); }
        catch (e) { console.error('dictionary admin notification failed', adminId, e?.description || e); }
      }
      await ctx.reply(t(lang, 'dictionary_sent'));
    } catch (e) {
      console.error('dictionary failed', e?.message || e);
      await ctx.reply(t(lang, 'ai_unavailable'));
    }
  });

  // Called from the main private text handler before ordinary menu fallback.
  async function handleText(ctx, user, lang, text) {
    const mode = await db.getState(env.DB, 0, `report_mode_${user.user_id}`);
    if (!mode) return false;
    if (text.length > MAX_DRAFT) { await ctx.reply(t(lang, 'report_too_long', { max: MAX_DRAFT })); return true; }
    if (!['draft', 'edit', 'revise'].includes(mode)) return false;
    
    // Validate German effort for new drafts and edits (not for revisions with instructions)
    if (mode === 'draft' || mode === 'edit') {
      const group = await db.getUserGroup(env.DB, user.user_id);
      if (group) {
        const validation = validateGermanEffort(text, group.level);
        if (!validation.valid) {
          const thresholdPct = Math.round(validation.threshold * 100);
          const ratioPct = Math.round(validation.ratio * 100);
          await ctx.reply(t(lang, 'report_low_german', { 
            level: group.level, 
            threshold: thresholdPct, 
            ratio: ratioPct 
          }));
          return true; // Handled - user needs to rewrite
        }
      }
    }
    
    try {
      if (mode === 'revise') {
        const draft = await current(user.user_id);
        if (!draft) { await clearMode(user.user_id); await ctx.reply(t(lang, 'report_expired')); return true; }
        await revise(ctx, user, lang, draft.original, text);
      } else {
        await revise(ctx, user, lang, text);
      }
    } catch (e) {
      console.error('report revision failed', e?.message || e);
      await ctx.reply(t(lang, 'ai_unavailable'));
    }
    return true;
  }

  return { start, showTheme, handleText };
}

/** Generate and announce one theme per group immediately after the midnight report. */
export async function postDailyThemes(bot, env) {
  for (const group of await db.getAllLevelGroups(env.DB)) {
    try {
      if (await db.getTheme(env.DB, group.chat_id, logic.todayTehran())) continue;
      const theme = await ai.makeTheme(env, group.level);
      await db.saveTheme(env.DB, group.chat_id, logic.todayTehran(), theme.theme, theme.prompt, nowSec());
      await bot.api.sendMessage(group.chat_id, `💡 Today's writing theme: ${theme.theme}\n${theme.prompt}\n\nWrite about it in your private AI report to earn +10 bonus points.`);
    } catch (e) { console.error(`Theme failed for chat ${group.chat_id}:`, e?.message || e); }
  }
}
