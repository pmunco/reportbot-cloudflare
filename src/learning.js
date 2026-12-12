import { InlineKeyboard } from 'grammy';
import { DateTime } from 'luxon';
import * as db from './db.js';
import * as logic from './logic.js';
import * as ai from './ai.js';
import { t } from './i18n.js';
import { nowSec } from './seats.js';

const DRAFT_TTL = 30 * 60;
const MAX_DRAFT = 3500;
const WORD_PICK_TTL = 24 * 60 * 60;
const escHtml = (value) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');


export function normalizeWordSelectionInput(input) {
  const digits = '۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩';
  const normalized = String(input || '').replace(/[۰-۹٠-٩]/g, ch => {
    const index = digits.indexOf(ch);
    return String(index < 10 ? index : index - 10);
  });
  let parts = normalized.split(/[,;،٬\n]+/).map(x => x.trim()).filter(Boolean);
  if (parts.length === 1 && /^\d+(?:\s+\d+)+$/.test(parts[0])) parts = parts[0].split(/\s+/);
  return parts;
}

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
  const { gate, show, showMenu, isAdmin, refreshDailyStatus } = helpers;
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
    await db.delState(env.DB, 0, `report_words_${user.user_id}`);
    const existing = await db.findReportId(env.DB, group.chat_id, user.user_id, logic.todayTehran());
    if (existing) return show(ctx, t(lang, 'report_already'), helpers.backKb(lang));
    await db.deleteDraft(env.DB, user.user_id);
    await Promise.all(['ai_support_', 'support_'].map(prefix => db.delState(env.DB, 0, prefix + user.user_id)));
    await setMode(user.user_id, 'draft');
    const theme = await db.getTheme(env.DB, group.chat_id, logic.todayTehran());
    const themeText = theme
      ? t(lang, 'theme_current', { theme: theme.theme, prompt: theme.prompt })
      : t(lang, 'theme_none');
    const prompt = `${themeText}\n\n${t(lang, 'report_ask')}`;
    return show(ctx, prompt, new InlineKeyboard().text(t(lang, 'b_cancel'), 'r:cancel'));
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

  function previewKeyboard(lang, canConfirm = true, translationReady = true) {
    const kb = new InlineKeyboard();
    if (canConfirm) {
      kb.text(t(lang, 'b_confirm_report'), 'r:confirm').row();
      kb.text(t(lang, 'b_revise_report'), 'r:revise').text(t(lang, 'b_edit_report'), 'r:edit').row();
    } else {
      if (!translationReady) kb.text(t(lang, 'b_retry_translation'), 'r:translate').row();
      kb.text(t(lang, 'b_edit_report'), 'r:edit').row();
      kb.text(t(lang, 'b_revise_report'), 'r:revise').row();
    }
    kb.text(t(lang, 'b_discard_report'), 'r:cancel');
    return kb;
  }

  async function showPreview(ctx, draft, lang) {
    let explanations = [];
    try { explanations = JSON.parse(draft.explanations || '[]'); } catch {}
    const limit = await db.getSettings(env.DB, draft.chat_id);
    const length = String(draft.revised || '').length;
    const originalLength = String(draft.original || '').length;
    const translationReady = lang === 'de' || Boolean(String(draft.translation || '').trim());
    const canConfirm = length >= limit && translationReady;

    // Telegram renders a native copy control for preformatted blocks on supported clients.
    const reportBlock = `<b>${escHtml(t(lang, 'report_revised_title'))}</b>\n<pre>${escHtml(draft.revised)}</pre>\n<i>${escHtml(t(lang, 'report_copy_hint'))}</i>`;
    await ctx.reply(reportBlock, { parse_mode: 'HTML' });

    const translation = String(draft.translation || '').trim();
    if (translation && lang !== 'de') {
      const translationText = `<b>${escHtml(t(lang, 'report_translation_title'))}</b>\n\n${escHtml(translation)}`;
      for (const part of logic.splitMessage(translationText, 3900)) {
        await ctx.reply(part, { parse_mode: 'HTML' });
      }
    } else if (lang === 'de') {
      await ctx.reply(t(lang, 'report_translation_same'));
    } else {
      await ctx.reply(t(lang, 'report_translation_unavailable'));
    }

    if (Array.isArray(explanations) && explanations.length) {
      const details = explanations.map((e, i) => `${i+1}. ${e.error || ''} → ${e.correction || ''}\n${e.explanation || ''}`).join('\n\n');
      for (const part of logic.splitMessage('📖 ' + details)) await ctx.reply(part);
    }

    let summary = t(lang, 'report_preview', {
      feedback: (draft.feedback || t(lang, 'report_no_feedback')).slice(0, 350),
      theme: draft.related ? t(lang, 'report_theme_yes') : t(lang, 'report_theme_no'),
      explanations: '',
    });
    summary += `\n\n${t(lang, 'report_char_count', { original: originalLength, length, limit })}`;
    if (length < limit) summary += `\n\n${t(lang, 'report_short', { length, limit, missing: limit - length })}`;
    if (!translationReady) summary += `\n\n${t(lang, 'report_translation_required')}`;
    await ctx.reply(summary, { reply_markup: previewKeyboard(lang, canConfirm, translationReady) });
  }

  async function revise(ctx, user, lang, sourceText, instructions = '', preserveOriginal = false) {
    const group = await db.getUserGroup(env.DB, user.user_id);
    if (!group) { await clearMode(user.user_id); return show(ctx, t(lang, 'report_no_group'), helpers.backKb(lang)); }
    const theme = await db.getTheme(env.DB, group.chat_id, logic.todayTehran());
    const previousDraft = preserveOriginal ? await db.getDraft(env.DB, user.user_id) : null;
    const original = previousDraft?.original || sourceText;
    await ctx.reply(t(lang, 'report_working'));
    const result = await ai.reviseReport(env, { text: sourceText, level: group.level, lang, theme: theme?.theme, instructions });
    let translation = result.translation || '';
    if (lang === 'de') translation = result.text;
    else if (!translation) {
      try { translation = await ai.translateMessage(env, result.text, lang); }
      catch (e) { console.error('report translation failed', e?.message || e); }
    }
    const ts = nowSec();
    const draft = { user_id: user.user_id, chat_id: group.chat_id, date: logic.todayTehran(), original,
      revised: result.text, translation, feedback: result.feedback, related: result.related ? 1 : 0, stage: 'preview',
      explanations: JSON.stringify(result.explanations || []),
      vocabulary: JSON.stringify(result.vocabulary || []),
      created_at: ts, updated_at: ts };
    await db.saveDraft(env.DB, draft);
    await clearMode(user.user_id);
    await showPreview(ctx, draft, lang);
  }

  function phraseOccurs(report, phrase) {
    const normalize = value => String(value || '').normalize('NFKC').toLocaleLowerCase('de').replace(/\s+/g, ' ').trim();
    return normalize(report).includes(normalize(phrase));
  }

  async function sendWordSelectionPrompt(ctx, userId, lang, draft) {
    let vocabulary = [];
    try { vocabulary = JSON.parse(draft.vocabulary || '[]'); } catch {}
    vocabulary = (Array.isArray(vocabulary) ? vocabulary : [])
      .filter(v => v && typeof v.german === 'string' && v.german.trim() && phraseOccurs(draft.revised, v.german))
      .slice(0, 5);
    await db.setState(env.DB, 0, `report_words_${userId}`, JSON.stringify({
      chat_id: draft.chat_id, report_date: draft.date, report_text: draft.revised,
      vocabulary, created_at: nowSec(),
    }));

    let text = `${t(lang, 'report_words_intro')}\n\n`;
    if (vocabulary.length) {
      text += vocabulary.map((v, i) => `${i + 1}. <b>${escHtml(v.german)}</b> — ${escHtml(v[`meaning_${lang}`] || v.meaning_en || '')}`).join('\n');
      text += '\n\n';
    } else {
      text += `${t(lang, 'report_words_no_ai')}\n\n`;
    }
    text += t(lang, 'report_words_instructions');
    const kb = new InlineKeyboard().text(t(lang, 'b_skip_words'), 'r:words:skip');
    await ctx.reply(text, { parse_mode: 'HTML', reply_markup: kb });
  }

  async function acceptWordSelection(ctx, user, lang, input, stateRaw) {
    let state;
    try { state = JSON.parse(stateRaw); } catch { state = null; }
    if (!state || nowSec() - Number(state.created_at || 0) > WORD_PICK_TTL) {
      await db.delState(env.DB, 0, `report_words_${user.user_id}`);
      await ctx.reply(t(lang, 'report_words_expired'));
      return true;
    }
    const parts = normalizeWordSelectionInput(input);
    if (!parts.length) { await ctx.reply(t(lang, 'report_words_invalid')); return true; }

    const selected = [];
    const suggestions = Array.isArray(state.vocabulary) ? state.vocabulary : [];
    for (const part of parts) {
      if (/^\d+$/.test(part)) {
        const item = suggestions[Number(part) - 1];
        if (!item) { await ctx.reply(t(lang, 'report_words_invalid')); return true; }
        selected.push(String(item.german).trim());
      } else {
        const phrase = part.replace(/^['"“”]+|['"“”]+$/g, '').trim();
        if (!phrase || phrase.length > 120 || !phraseOccurs(state.report_text, phrase)) {
          await ctx.reply(t(lang, 'report_words_must_be_in_report', { phrase: phrase.slice(0, 80) }));
          return true;
        }
        selected.push(phrase);
      }
    }
    const unique = [...new Map(selected.map(x => [x.toLocaleLowerCase('de'), x])).values()];
    if (unique.length > 5) { await ctx.reply(t(lang, 'report_words_max')); return true; }

    await ctx.reply(t(lang, 'report_words_processing'));
    let translated;
    try { translated = await ai.translateWords(env, unique); }
    catch (e) {
      console.error('report word translation failed', e?.message || e);
      await ctx.reply(t(lang, 'report_words_retry'));
      return true;
    }
    const batchId = await db.addReportWordBatch(env.DB, {
      user_id: user.user_id, username: user.username, first_name: user.first_name,
      chat_id: state.chat_id, report_date: state.report_date, report_text: state.report_text,
      words: translated, created_at: nowSec(),
    });
    await db.delState(env.DB, 0, `report_words_${user.user_id}`);

    const displayName = user.first_name || user.username || `User ${user.user_id}`;
    const adminText = `<b>📥 Words suggested by user</b>\n\n` +
      `👤 <a href="tg://user?id=${Number(user.user_id)}">${escHtml(displayName)}</a> ` +
      `(ID: <code>${Number(user.user_id)}</code>)\n` +
      `📅 ${escHtml(state.report_date)}\n\n` +
      translated.map((w, i) => `${i + 1}. <b>${escHtml(w.word)}</b>\n   🇮🇷 ${escHtml(w.fa)}\n   🇬🇧 ${escHtml(w.en)}\n   🇩🇪 ${escHtml(w.de)}`).join('\n\n');
    const adminKb = new InlineKeyboard().text('👁 Review word list', `a:wordbatch:${batchId}`);
    for (const adminId of helpers.adminIds()) {
      try { await bot.api.sendMessage(adminId, adminText, { parse_mode: 'HTML', reply_markup: adminKb }); }
      catch (e) { console.error('word suggestion notification failed', adminId, e?.description || e); }
    }
    await ctx.reply(t(lang, 'report_words_submitted'));
    return true;
  }

  bot.callbackQuery('r:words:skip', guarded(async (ctx, user, lang) => {
    await db.delState(env.DB, 0, `report_words_${user.user_id}`);
    return ctx.reply(t(lang, 'report_words_skipped'));
  }));

  bot.callbackQuery('r:translate', guarded(async (ctx, user, lang) => {
    const draft = await current(user.user_id);
    if (!draft) return show(ctx, t(lang, 'report_expired'), helpers.backKb(lang));
    await ctx.reply(t(lang, 'report_translation_working'));
    try {
      draft.translation = await ai.translateMessage(env, draft.revised, lang);
      draft.updated_at = nowSec();
      await db.saveDraft(env.DB, draft);
      return showPreview(ctx, draft, lang);
    } catch (e) {
      console.error('manual report translation retry failed', e?.message || e);
      return ctx.reply(t(lang, 'report_translation_unavailable'));
    }
  }));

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
    if (draft.revised.length < limit) return ctx.reply(t(lang, 'report_short', { limit, length: draft.revised.length, missing: limit - draft.revised.length }));
    if (lang !== 'de' && !String(draft.translation || '').trim()) return ctx.reply(t(lang, 'report_translation_required'));
    const hash = logic.textHash(draft.revised);
    const since = DateTime.now().setZone(logic.TEHRAN).minus({ days: 30 }).toISODate();
    if (await db.isCopy(env.DB, draft.chat_id, hash, since, userId, draft.date)) return ctx.reply(t(lang, 'report_copy'));
    if (await db.findReportId(env.DB, draft.chat_id, userId, draft.date)) return ctx.reply(t(lang, 'report_already'));

    const owner = await db.getUser(env.DB, userId);
    const displayName = owner?.first_name || owner?.username || `User ${userId}`;
    const groupMessage = `<b>📝 Report by <a href="tg://user?id=${Number(userId)}">${escHtml(displayName)}</a> ` +
      `(ID: <code>${Number(userId)}</code>)</b>\n\n${escHtml(draft.revised)}`;
    let sent;
    try {
      sent = await bot.api.sendMessage(draft.chat_id, groupMessage, { parse_mode: 'HTML', disable_web_page_preview: true });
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
    if (refreshDailyStatus) {
      try { await refreshDailyStatus(bot, env.DB, draft.chat_id); }
      catch (e) { console.error('daily status refresh after report failed', e?.message || e); }
    }
    await ctx.reply(t(lang, 'report_sent', { group: group.title || group.chat_id,
      bonus: draft.related ? t(lang, 'report_bonus') : '' }));
    await sendWordSelectionPrompt(ctx, userId, lang, draft);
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
      const suggesterName = u?.first_name || u?.username || `User ${ctx.from.id}`;
      const adminText = `<b>📚 Dictionary suggestion #${id}</b>\n` +
        `<b>${escHtml(translation.word)}</b>\n\n🇮🇷 ${escHtml(translation.fa)}\n🇬🇧 ${escHtml(translation.en)}\n🇩🇪 ${escHtml(translation.de)}\n\n` +
        `Suggested by: <a href="tg://user?id=${Number(ctx.from.id)}">${escHtml(suggesterName)}</a> (ID <code>${Number(ctx.from.id)}</code>)`;
      for (const adminId of helpers.adminIds()) {
        try { await bot.api.sendMessage(adminId, adminText, { reply_markup: kb, parse_mode: 'HTML' }); }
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
    const wordPick = await db.getState(env.DB, 0, `report_words_${user.user_id}`);
    if (wordPick) return acceptWordSelection(ctx, user, lang, text, wordPick);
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
        await revise(ctx, user, lang, draft.revised, text, true);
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
