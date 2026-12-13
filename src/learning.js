import { InlineKeyboard } from 'grammy';
import { DateTime } from 'luxon';
import * as db from './db.js';
import * as logic from './logic.js';
import * as ai from './ai.js';
import { t } from './i18n.js';
import { nowSec } from './seats.js';
import { hasCurrentConsent } from './consent.js';

const DRAFT_TTL = 30 * 60;
const MAX_DRAFT = 3500;
const WORD_PICK_TTL = 24 * 60 * 60;
const escHtml = (value) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');



export function normalizeTranslationLanguage(userLanguage, telegramLanguage = 'en') {
  const supported = new Set(['fa', 'en', 'de']);
  const user = String(userLanguage || '').slice(0, 2).toLowerCase();
  const telegram = String(telegramLanguage || '').slice(0, 2).toLowerCase();
  return supported.has(user) ? user : (supported.has(telegram) ? telegram : 'en');
}

export function extractTranslationSource(message = {}, commandText = '') {
  const replied = message.reply_to_message;
  const source = replied?.text || replied?.caption || String(commandText || '');
  return {
    text: String(source || '').trim(),
    messageId: Number(replied?.message_id || message.message_id || 0),
    isReply: Boolean(replied),
  };
}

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

function normalizePhrase(value) {
  return String(value || '').normalize('NFKC').toLocaleLowerCase('de').replace(/\s+/g, ' ').trim();
}

function normalizeWordSelectionState(state = {}) {
  if (!state || typeof state !== 'object') state = {};
  return {
    ...state,
    vocabulary: Array.isArray(state.vocabulary) ? state.vocabulary : [],
    selected: Array.isArray(state.selected) ? state.selected.map(Number).filter(Number.isInteger) : [],
    custom: Array.isArray(state.custom) ? state.custom : [],
  };
}

function phraseOccurs(report, phrase) {
  const normalizedReport = normalizePhrase(report);
  const normalizedPhrase = normalizePhrase(phrase);
  return Boolean(normalizedPhrase) && normalizedReport.includes(normalizedPhrase);
}

export function toggleSuggestedWord(state, index) {
  state = normalizeWordSelectionState(state);
  const vocabulary = state.vocabulary;
  const selected = [...new Set(state.selected)];
  if (!Number.isInteger(index) || index < 0 || index >= vocabulary.length) {
    return { ...state, selected, selectionError: 'invalid' };
  }
  const next = selected.includes(index)
    ? selected.filter(value => value !== index)
    : (selected.length + (state.custom || []).length < 10 ? [...selected, index] : selected);
  return { ...state, selected: next, selectionError: next.length === selected.length && !selected.includes(index) ? 'max' : '' };
}

export function toggleAllSuggestedWords(state) {
  state = normalizeWordSelectionState(state);
  const vocabulary = state.vocabulary;
  const selected = [...new Set(state.selected)];
  const slots = Math.max(0, 10 - state.custom.length);
  const selectable = vocabulary.map((_, index) => index).slice(0, slots);
  const allSelected = selectable.length > 0 && selectable.every(index => selected.includes(index)) &&
    selected.length === selectable.length;
  if (allSelected) return { ...state, selected: [], selectionError: '' };
  return { ...state, selected: selectable, selectionError: '' };
}

export function addCustomReportWords(state, phrases) {
  state = normalizeWordSelectionState(state);
  const selected = [...new Set(state.selected)];
  const custom = [...state.custom];
  const added = [];
  for (const raw of phrases || []) {
    const phrase = String(raw || '').replace(/^['"“”]+|['"“”]+$/g, '').trim();
    if (!phrase || phrase.length > 120 || !phraseOccurs(state?.report_text, phrase)) {
      return { ok: false, reason: 'not_in_report', phrase, state };
    }
    const key = normalizePhrase(phrase);
    if (selected.some(i => normalizePhrase(state.vocabulary?.[i]?.german) === key) ||
        custom.some(item => normalizePhrase(item) === key) ||
        added.some(item => normalizePhrase(item) === key)) continue;
    added.push(phrase);
  }
  if (selected.length + custom.length + added.length > 10) {
    return { ok: false, reason: 'max', state };
  }
  return { ok: true, state: { ...state, custom: [...custom, ...added], awaiting_custom: false, selectionError: '' } };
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

function parseReportQuizQuestions(quiz) {
  try {
    const parsed = JSON.parse(quiz?.questions_json || '[]');
    return Array.isArray(parsed) ? parsed.slice(0, 3) : [];
  } catch { return []; }
}

function renderReportQuizGroupText(quiz, leaderboard = [], closed = false) {
  const questions = parseReportQuizQuestions(quiz);
  const questionLines = questions.map((q, i) => `${i + 1}. ${ai.toTelegramHtml(q.question)}`);
  const top = leaderboard.slice(0, 10);
  const scoreLines = top.length
    ? top.map((row, i) => `${i + 1}. ${ai.toTelegramHtml(row.display_name || `User ${row.user_id}`)} — <b>${Number(row.correct || 0)}/3 richtig</b>`)
    : ['Noch keine vollständigen Antworten.'];
  if (leaderboard.length > top.length) scoreLines.push(`… und ${leaderboard.length - top.length} weitere Teilnehmende.`);
  const status = closed
    ? '\n\n⌛ Dieses Quiz ist geschlossen.'
    : '\n\n⏳ Antworten sind bis Mitternacht (Teheraner Zeit) möglich.';
  return `${t('de', 'comprehension_group_intro')}\n\n${questionLines.join('\n')}\n\n${t('de', 'comprehension_score_heading')}\n${scoreLines.join('\n')}${status}`;
}

export function registerLearning(bot, env, helpers) {
  const { gate, show, showMenu, isAdmin, refreshDailyStatus, scheduleDelete, sendTemporary } = helpers;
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
      await deletePreviewMessages(userId);
      return null;
    }
    return draft;
  };
  const setMode = (userId, mode) => db.setState(env.DB, 0, `report_mode_${userId}`, mode);
  const clearMode = (userId) => db.delState(env.DB, 0, `report_mode_${userId}`);
  const transientError = (ctx, lang, key, params = {}) => sendTemporary
    ? sendTemporary(ctx, t(lang, key, params), {}, { trigger: 'next_action' })
    : ctx.reply(t(lang, key, params));

  function quizDeepLink(quizId) {
    const username = String(bot.botInfo?.username || env.BOT_USERNAME || env.TELEGRAM_BOT_USERNAME || '').replace(/^@/, '').trim();
    return username ? `https://t.me/${username}?start=quiz_${Number(quizId)}` : '';
  }

  function privateQuizKeyboard(quizId, questionIndex, question, lang = 'en') {
    // Comprehension answers are always typed; the only button is to pause.
    return new InlineKeyboard().text(t(lang, 'b_cancel'), `cq:cancel:${quizId}`);
  }

  function privateQuizQuestionText(user, question, questionIndex, feedback = '') {
    const lang = user.lang || 'en';
    const title = t(lang, 'comprehension_question_title', { n: questionIndex + 1 });
    const answerPrompt = `\n\n${t(lang, 'comprehension_answer_prompt')}`;
    return `${feedback ? `${feedback}\n\n` : ''}<b>${title}</b>\n\n${ai.toTelegramHtml(question.question)}${answerPrompt}`;
  }

  async function updateGroupQuizMessage(quizId, closed = false) {
    const quiz = await db.getReportComprehensionQuiz(env.DB, quizId);
    if (!quiz?.group_message_id) return;
    const leaderboard = await db.getReportComprehensionLeaderboard(env.DB, quizId);
    const text = renderReportQuizGroupText(quiz, leaderboard, closed || quiz.status !== 'open');
    const username = String(bot.botInfo?.username || env.BOT_USERNAME || env.TELEGRAM_BOT_USERNAME || '').replace(/^@/, '').trim();
    const replyMarkup = !closed && quiz.status === 'open' && username
      ? new InlineKeyboard().url(t('de', 'comprehension_button'), `https://t.me/${username}?start=quiz_${quizId}`)
      : { inline_keyboard: [] };
    try {
      await bot.api.editMessageText(quiz.chat_id, quiz.group_message_id, text, {
        parse_mode: 'HTML', disable_web_page_preview: true,
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      });
    } catch (e) {
      if (!/message is not modified/i.test(String(e?.description || e))) console.error('group comprehension quiz update failed', quizId, e?.description || e?.message || e);
    }
  }

  async function createAndPostComprehensionQuiz(reportId, chatId, reportDate, authorUserId, reportText) {
    const username = String(bot.botInfo?.username || env.BOT_USERNAME || env.TELEGRAM_BOT_USERNAME || '').replace(/^@/, '').trim();
    if (!username) throw new Error('BOT_USERNAME is unavailable; cannot create quiz deep link.');
    const closesAt = Math.floor(DateTime.fromISO(reportDate, { zone: logic.TEHRAN }).plus({ days: 1 }).startOf('day').toSeconds());
    if (closesAt <= nowSec()) return null;
    const generated = await ai.generateComprehensionQuiz(env, reportText);
    const quiz = await db.createReportComprehensionQuiz(env.DB, {
      report_id: reportId, chat_id: chatId, report_date: reportDate,
      author_user_id: authorUserId, questions: generated.questions,
      created_at: nowSec(), closes_at: closesAt,
    });
    if (!quiz?.id || !quiz.inserted) return quiz;

    const keyboard = new InlineKeyboard().url(t('de', 'comprehension_button'), `https://t.me/${username}?start=quiz_${quiz.id}`);
    const text = renderReportQuizGroupText(quiz, [], false);
    const sent = await bot.api.sendMessage(chatId, text, {
      parse_mode: 'HTML', disable_web_page_preview: true, reply_markup: keyboard,
    });
    await db.setReportComprehensionQuizMessage(env.DB, quiz.id, sent.message_id);
    await db.logAnalyticsEvent(env.DB, 'report_comprehension_quiz_created', {
      userId: authorUserId, chatId, properties: { quiz_id: quiz.id, report_id: reportId, provider: generated.provider },
    }).catch(e => console.warn('comprehension quiz analytics failed', e?.message || e));
    return { ...quiz, group_message_id: sent.message_id };
  }

  async function startComprehensionQuiz(ctx, user, quizId) {
    const quiz = await db.getReportComprehensionQuiz(env.DB, quizId);
    if (!quiz) return ctx.reply(t(user.lang || 'en', 'comprehension_closed'));
    if (quiz.status !== 'open' || Number(quiz.closes_at) <= nowSec()) {
      if (quiz.status === 'open') await db.closeReportComprehensionQuiz(env.DB, quizId);
      await updateGroupQuizMessage(quizId, true);
      return ctx.reply(t(user.lang || 'en', 'comprehension_closed'));
    }
    if (!hasCurrentConsent(user) || await db.isBotAccessBanned(env.DB, user.user_id)) {
      return ctx.reply(t(user.lang || 'en', 'consent_withdrawn_blocked'));
    }
    let questions = parseReportQuizQuestions(quiz);
    if (questions.length !== 3) return ctx.reply(t(user.lang || 'en', 'comprehension_closed'));
    const hadLegacyChoices = questions.some(question => !question.expected_answer && Array.isArray(question.options));
    if (hadLegacyChoices) {
      questions = questions.map(question => ({
        question: String(question.question || ''),
        expected_answer: String(question.expected_answer || question.options?.[Number(question.correct_index)] || ''),
        accepted_answers: Array.isArray(question.accepted_answers) ? question.accepted_answers : [],
      }));
      if (questions.some(question => !question.expected_answer)) return ctx.reply(t(user.lang || 'en', 'comprehension_closed'));
      await db.updateReportComprehensionQuestions(env.DB, quizId, questions);
    }
    await db.startReportComprehensionSession(env.DB, quizId, user, nowSec());
    const progress = await db.getReportComprehensionProgress(env.DB, quizId, user.user_id);
    if (progress.length >= 3) {
      const correct = progress.reduce((n, row) => n + (Number(row.is_correct) ? 1 : 0), 0);
      return ctx.reply(t(user.lang || 'en', 'comprehension_complete', { correct }));
    }
    const index = progress.length;
    const question = questions[index];
    const text = privateQuizQuestionText(user, question, index);
    const keyboard = privateQuizKeyboard(quizId, index, question, user.lang || 'en');
    let sent = null;
    const previous = await db.getState(env.DB, 0, `report_quiz_active_${user.user_id}`);
    if (previous) {
      try {
        const active = JSON.parse(previous);
        if (Number(active.quiz_id) === Number(quizId) && Number(active.message_id) > 0) {
          await bot.api.editMessageText(user.user_id, Number(active.message_id), text, { parse_mode: 'HTML', reply_markup: keyboard });
          sent = { message_id: Number(active.message_id) };
        } else if (Number(active.message_id) > 0) {
          await bot.api.deleteMessage(user.user_id, Number(active.message_id)).catch(() => {});
        }
      } catch { /* the previous prompt may have been deleted; send a new one */ }
    }
    if (!sent) sent = await bot.api.sendMessage(user.user_id, text, { parse_mode: 'HTML', reply_markup: keyboard });
    await db.setState(env.DB, 0, `report_quiz_active_${user.user_id}`, JSON.stringify({
      quiz_id: Number(quizId), message_id: sent.message_id, question_index: index,
    }));
    await db.logAnalyticsEvent(env.DB, 'report_comprehension_quiz_started', {
      userId: user.user_id, chatId: quiz.chat_id, properties: { quiz_id: Number(quizId) },
    }).catch(() => {});
    return sent;
  }

  bot.callbackQuery(/^cq:cancel:(\d+)$/, async ctx => {
    await ctx.answerCallbackQuery().catch(() => {});
    if (ctx.chat?.type !== 'private') return;
    const quizId = Number(ctx.match[1]);
    const active = await db.getState(env.DB, 0, `report_quiz_active_${ctx.from.id}`);
    let currentQuizId = 0;
    try { currentQuizId = Number(JSON.parse(active || '{}').quiz_id); } catch {}
    if (currentQuizId !== quizId) return;
    await db.delState(env.DB, 0, `report_quiz_active_${ctx.from.id}`);
    return ctx.editMessageText(t((await db.getUser(env.DB, ctx.from.id))?.lang || 'en', 'comprehension_cancelled'), {
      reply_markup: { inline_keyboard: [] },
    }).catch(() => {});
  });

  bot.callbackQuery(/^cq:a:(\d+):(\d+):(\d+)$/, async ctx => {
    await ctx.answerCallbackQuery().catch(() => {});
    if (ctx.chat?.type !== 'private') return;
    const [, quizIdRaw, questionIndexRaw, optionIndexRaw] = ctx.match;
    const quizId = Number(quizIdRaw), questionIndex = Number(questionIndexRaw), optionIndex = Number(optionIndexRaw);
    const user = await db.getUser(env.DB, ctx.from.id);
    const lang = user?.lang || 'en';
    if (!hasCurrentConsent(user) || await db.isBotAccessBanned(env.DB, ctx.from.id)) {
      return ctx.reply(t(lang, 'consent_withdrawn_blocked'));
    }
    const quiz = await db.getReportComprehensionQuiz(env.DB, quizId);
    if (!quiz || quiz.status !== 'open' || Number(quiz.closes_at) <= nowSec()) {
      if (quiz?.status === 'open') await db.closeReportComprehensionQuiz(env.DB, quizId);
      await updateGroupQuizMessage(quizId, true);
      return ctx.editMessageText(t(lang, 'comprehension_closed')).catch(() => {});
    }
    let questions = parseReportQuizQuestions(quiz);
    if (!questions[questionIndex]) return ctx.reply(t((await db.getUser(env.DB, ctx.from.id))?.lang || 'en', 'comprehension_closed'));
    const hadLegacyChoices = questions.some(question => !question.expected_answer && Array.isArray(question.options));
    if (hadLegacyChoices) {
      questions = questions.map(question => ({
        question: String(question.question || ''),
        expected_answer: String(question.expected_answer || question.options?.[Number(question.correct_index)] || ''),
        accepted_answers: Array.isArray(question.accepted_answers) ? question.accepted_answers : [],
      }));
      if (questions.some(question => !question.expected_answer)) return ctx.reply(t((await db.getUser(env.DB, ctx.from.id))?.lang || 'en', 'comprehension_closed'));
      await db.updateReportComprehensionQuestions(env.DB, quizId, questions);
      const learner = await db.getUser(env.DB, ctx.from.id) || { user_id: ctx.from.id, lang: 'en' };
      const promptText = privateQuizQuestionText(learner, questions[questionIndex], questionIndex);
      await ctx.editMessageText(promptText, {
        parse_mode: 'HTML',
        reply_markup: privateQuizKeyboard(quizId, questionIndex, questions[questionIndex], learner.lang || 'en'),
      }).catch(() => {});
      await db.setState(env.DB, 0, `report_quiz_active_${ctx.from.id}`, JSON.stringify({
        quiz_id: quizId, message_id: Number(ctx.callbackQuery?.message?.message_id || 0), question_index: questionIndex,
      }));
      return;
    }
    const progress = await db.getReportComprehensionProgress(env.DB, quizId, ctx.from.id);
    if (questionIndex !== progress.length || !questions[questionIndex] || optionIndex < 0 || optionIndex > 3) {
      return ctx.reply(t(lang, 'comprehension_already_done'));
    }
    const question = questions[questionIndex];
    if (!Array.isArray(question?.options) || !Number.isInteger(Number(question.correct_index))) {
      return ctx.reply(t(lang, 'comprehension_answer_prompt'));
    }
    const correct = optionIndex === Number(question.correct_index);
    const result = await db.addReportComprehensionAnswer(env.DB, quizId, ctx.from.id,
      questionIndex, optionIndex, correct, nowSec());
    if (!result.inserted) return ctx.reply(t(lang, 'comprehension_already_done'));
    const feedback = correct ? t(lang, 'comprehension_correct')
      : t(lang, 'comprehension_wrong', { answer: ai.toTelegramHtml(question.options[Number(question.correct_index)]) });
    if (result.completed) {
      await ctx.editMessageText(`${feedback}\n\n${t(lang, 'comprehension_complete', { correct: result.correct })}`, { reply_markup: { inline_keyboard: [] } }).catch(() => {});
      await db.delState(env.DB, 0, `report_quiz_active_${ctx.from.id}`).catch(() => {});
      await db.logAnalyticsEvent(env.DB, 'report_comprehension_quiz_completed', {
        userId: ctx.from.id, chatId: quiz.chat_id, properties: { quiz_id: quizId, correct: result.correct, total: 3 },
      }).catch(() => {});
      await updateGroupQuizMessage(quizId, false);
      return;
    }
    const nextIndex = result.answered;
    const nextQuestion = questions[nextIndex];
    return ctx.editMessageText(privateQuizQuestionText(user || { lang }, nextQuestion, nextIndex, feedback), {
      parse_mode: 'HTML', reply_markup: privateQuizKeyboard(quizId, nextIndex, nextQuestion),
    }).catch(e => console.error('next comprehension question edit failed', e?.description || e?.message || e));
  });

  async function start(ctx, user, lang) {
    const group = await db.getUserGroup(env.DB, user.user_id);
    if (!group) return show(ctx, t(lang, 'report_no_group'), helpers.backKb(lang));
    const previousWordState = await db.getState(env.DB, 0, `report_words_${user.user_id}`);
    if (previousWordState) {
      try {
        const parsed = JSON.parse(previousWordState);
        if (parsed?.prompt_message_id) await bot.api.deleteMessage(user.user_id, Number(parsed.prompt_message_id)).catch(() => {});
      } catch {}
    }
    await db.delState(env.DB, 0, `report_words_${user.user_id}`);
    const existing = await db.findReportId(env.DB, group.chat_id, user.user_id, logic.todayTehran());
    if (existing) return show(ctx, t(lang, 'report_already'), helpers.backKb(lang));
    await deletePreviewMessages(user.user_id);
    await db.deleteDraft(env.DB, user.user_id);
    await Promise.all(['ai_support_', 'support_'].map(prefix => db.delState(env.DB, 0, prefix + user.user_id)));
    await setMode(user.user_id, 'draft');
    const theme = await db.getTheme(env.DB, group.chat_id, logic.todayTehran());
    const themeText = theme
      ? ai.toTelegramHtml(t(lang, 'theme_current', { theme: theme.theme, prompt: theme.prompt }))
      : t(lang, 'theme_none');
    const prompt = ai.toTelegramHtml(`${themeText}\n\n${t(lang, 'report_ask')}`);
    return show(ctx, prompt, new InlineKeyboard().text(t(lang, 'b_cancel'), 'r:cancel'), { parse_mode: 'HTML' });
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
    const text = theme ? ai.toTelegramHtml(t(lang, 'theme_current', { theme: theme.theme, prompt: theme.prompt })) : t(lang, 'theme_none');
    return show(ctx, text, helpers.backKb(lang), theme ? { parse_mode: 'HTML' } : {});
  }));

  async function showTheme(ctx, user, lang) {
    const group = await db.getUserGroup(env.DB, user.user_id);
    if (!group) return show(ctx, t(lang, 'report_no_group'), helpers.backKb(lang));
    const theme = await db.getTheme(env.DB, group.chat_id, logic.todayTehran());
    const text = theme ? ai.toTelegramHtml(t(lang, 'theme_current', { theme: theme.theme, prompt: theme.prompt })) : t(lang, 'theme_none');
    return show(ctx, text, helpers.backKb(lang), theme ? { parse_mode: 'HTML' } : {});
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

  async function deletePreviewMessages(userId, keep = []) {
    let ids = [];
    try { ids = JSON.parse(await db.getState(env.DB, 0, `report_preview_messages_${userId}`) || '[]'); } catch {}
    const keepSet = new Set(keep.map(Number));
    const removeIds = (Array.isArray(ids) ? ids : []).map(Number)
      .filter(id => Number.isSafeInteger(id) && !keepSet.has(id));
    await Promise.all(removeIds.map(id => bot.api.deleteMessage(Number(userId), id).catch(() => {})));
    const currentScreen = Number(await db.getState(env.DB, Number(userId), 'last_screen') || 0);
    if (removeIds.includes(currentScreen)) await db.delState(env.DB, Number(userId), 'last_screen');
    await db.delState(env.DB, 0, `report_preview_messages_${userId}`);
    await db.delState(env.DB, 0, `report_preview_summary_${userId}`);
  }

  async function showPreview(ctx, draft, lang) {
    const currentScreen = Number(await db.getState(env.DB, draft.user_id, 'last_screen') || 0);
    if (currentScreen) {
      await bot.api.deleteMessage(draft.user_id, currentScreen).catch(() => {});
      await db.delState(env.DB, draft.user_id, 'last_screen');
    }
    await deletePreviewMessages(draft.user_id);
    const messageIds = [];
    const send = async (text, extra = {}) => {
      const sent = await ctx.reply(text, extra);
      if (Number.isSafeInteger(sent?.message_id)) messageIds.push(sent.message_id);
      return sent;
    };

    let explanations = [];
    try { explanations = JSON.parse(draft.explanations || '[]'); } catch {}
    const limit = await db.getSettings(env.DB, draft.chat_id);
    const length = String(draft.revised || '').length;
    const originalLength = String(draft.original || '').length;
    const translationReady = Boolean(String(draft.translation || '').trim());
    const canConfirm = length >= limit && translationReady;

    const reportBlock = `<b>${escHtml(t(lang, 'report_revised_title'))}</b>\n<pre>${escHtml(draft.revised)}</pre>\n<i>${escHtml(t(lang, 'report_copy_hint'))}</i>`;
    await send(reportBlock, { parse_mode: 'HTML', disable_web_page_preview: true });

    const translation = String(draft.translation || '').trim();
    if (translation) {
      const translationText = `<b>${escHtml(t(lang, 'report_translation_title'))}</b>\n\n${ai.toTelegramHtml(translation)}`;
      for (const part of logic.splitMessage(translationText, 3900)) await send(part, { parse_mode: 'HTML' });
    } else {
      await send(t(lang, 'report_translation_unavailable'));
    }

    if (Array.isArray(explanations) && explanations.length) {
      const details = explanations.map((e, i) =>
        `${i+1}. ${ai.toTelegramHtml(e.error || '')} → ${ai.toTelegramHtml(e.correction || '')}\n${ai.toTelegramHtml(e.explanation || '')}`
      ).join('\n\n');
      for (const part of logic.splitMessage('📖 ' + details)) await send(part, { parse_mode: 'HTML' });
    }

    let summary = t(lang, 'report_preview', {
      feedback: (draft.feedback || t(lang, 'report_no_feedback')).slice(0, 350),
      theme: draft.related ? t(lang, 'report_theme_yes') : t(lang, 'report_theme_no'),
      explanations: '',
    });
    summary += `\n\n${t(lang, 'report_char_count', { original: originalLength, length, limit })}`;
    if (length < limit) summary += `\n\n${t(lang, 'report_short', { length, limit, missing: limit - length })}`;
    if (!translationReady) summary += `\n\n${t(lang, 'report_translation_required')}`;
    const summaryMessage = await send(ai.toTelegramHtml(summary), {
      reply_markup: previewKeyboard(lang, canConfirm, translationReady),
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    });
    await db.setState(env.DB, 0, `report_preview_messages_${draft.user_id}`, JSON.stringify(messageIds));
    await db.setState(env.DB, 0, `report_preview_summary_${draft.user_id}`, String(summaryMessage.message_id));
  }

  async function revise(ctx, user, lang, sourceText, instructions = '', preserveOriginal = false) {
    const group = await db.getUserGroup(env.DB, user.user_id);
    if (!group) { await clearMode(user.user_id); return show(ctx, t(lang, 'report_no_group'), helpers.backKb(lang)); }
    const theme = await db.getTheme(env.DB, group.chat_id, logic.todayTehran());
    const previousDraft = preserveOriginal ? await db.getDraft(env.DB, user.user_id) : null;
    const original = previousDraft?.original || sourceText;
    const working = await ctx.reply(t(lang, 'report_working'));
    let result;
    let translation = '';
    try {
      const translationLang = lang === 'de' ? (['fa', 'en'].includes(user.translation_lang) ? user.translation_lang : 'en') : lang;
      result = await ai.reviseReport(env, { text: sourceText, level: group.level, lang, translationLang, theme: theme?.theme, instructions });
      translation = result.translation || '';
      if (!translation) {
        try { translation = await ai.translateMessage(env, result.text, translationLang); }
        catch (e) { console.error('report translation failed', e?.message || e); }
      }
    } finally {
      await ctx.api.deleteMessage(ctx.chat.id, working.message_id).catch(() => {});
    }
    const ts = nowSec();
    const draft = { user_id: user.user_id, chat_id: group.chat_id, date: logic.todayTehran(), original,
      revised: result.text, translation, feedback: result.feedback, related: result.related ? 1 : 0, stage: 'preview',
      explanations: JSON.stringify(result.explanations || []),
      vocabulary: JSON.stringify(result.vocabulary || []),
      created_at: ts, updated_at: ts };
    await db.saveDraft(env.DB, draft);
    // Downloadable audit trail: keep the exact user input/instructions and the
    // AI revision/translation together. Logging is best-effort and never blocks reports.
    try {
      const question = preserveOriginal
        ? `Current report being revised:\n${sourceText}\n\nUser's revision instructions:\n${instructions}`
        : sourceText;
      const translationLang = lang === 'de' ? (['fa', 'en'].includes(user.translation_lang) ? user.translation_lang : 'en') : lang;
      const answer = `Revised German report:\n${result.text}\n\nTranslation (${translationLang}):\n${translation || '[not available]'}\n\nAI feedback:\n${result.feedback || ''}`;
      await db.addAiSupportLog(env.DB, {
        user_id: user.user_id, username: user.username, first_name: user.first_name,
        lang, question, answer, provider: result.provider || null,
        feature: preserveOriginal ? 'report_revision_followup' : 'report_revision', created_at: ts,
      });
    } catch (logError) {
      console.error('report AI conversation log failed', logError?.message || logError);
    }
    await clearMode(user.user_id);
    await showPreview(ctx, draft, lang);
  }

  function wordSelectionText(state, lang, note = '') {
    state = normalizeWordSelectionState(state);
    let text = `${t(lang, 'report_words_intro')}\n\n`;
    if (state.vocabulary.length) {
      text += state.vocabulary.map((v, i) => {
        const meaningLang = state.meaning_lang || lang;
        const meaning = (meaningLang === 'de' ? v.meaning_en : v[`meaning_${meaningLang}`]) || v.meaning_en || v.meaning_fa || '';
        return `${state.selected.includes(i) ? '☑️' : '▫️'} ${i + 1}. <b>${ai.toTelegramHtml(v.german)}</b>${meaning ? ` — ${ai.toTelegramHtml(meaning)}` : ''}`;
      }).join('\n');
      text += '\n';
    } else {
      text += `${t(lang, 'report_words_no_ai')}\n`;
    }
    if (state.custom.length) {
      text += `\n<b>✍️ Your own:</b> ${state.custom.map(escHtml).join(' · ')}\n`;
    }
    text += `\n<b>${state.selected.length + state.custom.length}/10</b> selected. ${escHtml(t(lang, 'report_words_instructions'))}`;
    if (note) text += `\n\n${escHtml(note)}`;
    return text;
  }

  function wordSelectionKeyboard(state, lang) {
    state = normalizeWordSelectionState(state);
    const kb = new InlineKeyboard();
    state.vocabulary.forEach((v, i) => {
      const checked = state.selected.includes(i);
      kb.text(`${checked ? '☑️' : '▫️'} ${i + 1}. ${String(v.german).slice(0, 34)}`, `r:words:toggle:${i}`).row();
    });
    const availableSlots = Math.max(0, 10 - state.custom.length);
    const selectable = state.vocabulary.map((_, i) => i).slice(0, availableSlots);
    if (selectable.length) {
      const allSelected = selectable.every(i => state.selected.includes(i)) &&
        state.selected.length === selectable.length;
      kb.text(allSelected ? '↩️ Deselect all' : '☑️ Select all', 'r:words:all').row();
    }
    kb.text('✍️ Write your own', 'r:words:custom').row();
    if (state.selected.length + state.custom.length) {
      kb.text(`📥 Submit (${state.selected.length + state.custom.length}/10)`, 'r:words:submit').row();
    }
    kb.text(t(lang, 'b_skip_words'), 'r:words:skip');
    return kb;
  }

  async function updateWordSelectionMessage(userId, state, lang, note = '') {
    state = normalizeWordSelectionState(state);
    const messageId = Number(state.prompt_message_id);
    if (!messageId) return;
    await bot.api.editMessageText(userId, messageId, wordSelectionText(state, lang, note), {
      parse_mode: 'HTML',
      reply_markup: wordSelectionKeyboard(state, lang),
      disable_web_page_preview: true,
    }).catch(e => console.error('word selection prompt update failed', e?.description || e));
  }

  async function sendWordSelectionPrompt(ctx, user, lang, draft) {
    let vocabulary = [];
    try { vocabulary = JSON.parse(draft.vocabulary || '[]'); } catch {}
    vocabulary = (Array.isArray(vocabulary) ? vocabulary : [])
      .filter(v => v && typeof v.german === 'string' && v.german.trim() && phraseOccurs(draft.revised, v.german))
      .slice(0, 10);
    const state = {
      chat_id: draft.chat_id, report_date: draft.date, report_text: draft.revised,
      vocabulary, selected: [], custom: [], awaiting_custom: false,
      meaning_lang: lang === 'de' ? (['fa', 'en'].includes(user.translation_lang) ? user.translation_lang : 'en') : lang,
      created_at: nowSec(),
    };
    const sent = await ctx.reply(wordSelectionText(state, lang), {
      parse_mode: 'HTML', reply_markup: wordSelectionKeyboard(state, lang),
      disable_web_page_preview: true,
    });
    state.prompt_message_id = sent.message_id;
    await db.setState(env.DB, 0, `report_words_${user.user_id}`, JSON.stringify(state));
  }

  async function submitWordSelection(ctx, user, lang, state) {
    state = normalizeWordSelectionState(state);
    const selected = state.vocabulary.filter((_, index) => state.selected.includes(index)).map(v => String(v.german).trim());
    const unique = [...new Map([...selected, ...state.custom].map(x => [normalizePhrase(x), x])).values()];
    if (!unique.length) {
      await updateWordSelectionMessage(user.user_id, state, lang, t(lang, 'report_words_invalid'));
      return;
    }
    if (unique.length > 10) {
      await updateWordSelectionMessage(user.user_id, state, lang, t(lang, 'report_words_max'));
      return;
    }

    await bot.api.editMessageText(user.user_id, state.prompt_message_id, t(lang, 'report_words_processing')).catch(() => {});
    let translated;
    try {
      translated = await ai.translateWords(env, unique);
    } catch (e) {
      console.error('report word translation failed', e?.message || e);
      state.awaiting_custom = false;
      await updateWordSelectionMessage(user.user_id, state, lang, t(lang, 'report_words_retry'));
      return;
    }

    const batchId = await db.addReportWordBatch(env.DB, {
      user_id: user.user_id, username: user.username, first_name: user.first_name,
      chat_id: state.chat_id, report_date: state.report_date, report_text: state.report_text,
      words: translated, created_at: nowSec(),
    });
    try {
      await db.addAiSupportLog(env.DB, {
        user_id: user.user_id, username: user.username, first_name: user.first_name, lang,
        question: `Vocabulary selected from report:\n${unique.join(', ')}`,
        answer: translated.map(w => `${w.word}: FA ${w.fa} | EN ${w.en} | DE ${w.de}`).join('\n'),
        provider: 'AI vocabulary translation', feature: 'report_vocabulary', created_at: nowSec(),
      });
    } catch (logError) { console.error('report vocabulary conversation log failed', logError?.message || logError); }
    await db.delState(env.DB, 0, `report_words_${user.user_id}`);
    await bot.api.deleteMessage(user.user_id, state.prompt_message_id).catch(() => {});

    const displayName = user.first_name || user.username || `User ${user.user_id}`;
    const adminText = `<b>📥 Words suggested by user</b>\n\n` +
      `👤 <a href="tg://user?id=${Number(user.user_id)}">${escHtml(displayName)}</a> ` +
      `(ID: <code>${Number(user.user_id)}</code>)\n` +
      `📅 ${escHtml(state.report_date)}\n\n` +
      translated.map((w, i) => `${i + 1}. <b>${ai.toTelegramHtml(w.word)}</b>\n   🇮🇷 ${ai.toTelegramHtml(w.fa)}\n   🇬🇧 ${ai.toTelegramHtml(w.en)}`).join('\n\n');
    const adminKb = new InlineKeyboard().text('👁 Review word list', `a:wordbatch:${batchId}`);
    for (const adminId of helpers.adminIds()) {
      try { await bot.api.sendMessage(adminId, adminText, { parse_mode: 'HTML', reply_markup: adminKb }); }
      catch (e) { console.error('word suggestion notification failed', adminId, e?.description || e); }
    }
    if (sendTemporary) await sendTemporary(ctx, t(lang, 'report_words_submitted'), {}, { delaySeconds: 30, trigger: 'timer' });
    else await ctx.reply(t(lang, 'report_words_submitted'));
  }

  bot.callbackQuery(/^r:words:toggle:(\d)$/, guarded(async (ctx, user, lang) => {
    let state;
    try { state = JSON.parse(await db.getState(env.DB, 0, `report_words_${user.user_id}`) || 'null'); } catch {}
    if (!state || nowSec() - Number(state.created_at || 0) > WORD_PICK_TTL) {
      await db.delState(env.DB, 0, `report_words_${user.user_id}`);
      return ctx.deleteMessage().catch(() => {});
    }
    state = toggleSuggestedWord(state, Number(ctx.match[1]));
    await db.setState(env.DB, 0, `report_words_${user.user_id}`, JSON.stringify(state));
    return updateWordSelectionMessage(user.user_id, state, lang,
      state.selectionError === 'max' ? t(lang, 'report_words_max') : '');
  }));

  bot.callbackQuery('r:words:all', guarded(async (ctx, user, lang) => {
    let state;
    try { state = JSON.parse(await db.getState(env.DB, 0, `report_words_${user.user_id}`) || 'null'); } catch {}
    if (!state) return ctx.deleteMessage().catch(() => {});
    state = toggleAllSuggestedWords(state);
    await db.setState(env.DB, 0, `report_words_${user.user_id}`, JSON.stringify(state));
    return updateWordSelectionMessage(user.user_id, state, lang);
  }));

  bot.callbackQuery('r:words:custom', guarded(async (ctx, user, lang) => {
    let state;
    try { state = JSON.parse(await db.getState(env.DB, 0, `report_words_${user.user_id}`) || 'null'); } catch {}
    if (!state) return ctx.deleteMessage().catch(() => {});
    if (state.selected.length + state.custom.length >= 10) {
      return updateWordSelectionMessage(user.user_id, state, lang, t(lang, 'report_words_max'));
    }
    state.awaiting_custom = true;
    await db.setState(env.DB, 0, `report_words_${user.user_id}`, JSON.stringify(state));
    await bot.api.editMessageText(user.user_id, state.prompt_message_id,
      `${wordSelectionText(state, lang)}\n\n${escHtml(t(lang, 'report_words_custom_prompt'))}`,
      { parse_mode: 'HTML', reply_markup: new InlineKeyboard().text('⬅️ Back to selection', 'r:words:custom:cancel') }).catch(() => {});
  }));

  bot.callbackQuery('r:words:custom:cancel', guarded(async (ctx, user, lang) => {
    let state;
    try { state = JSON.parse(await db.getState(env.DB, 0, `report_words_${user.user_id}`) || 'null'); } catch {}
    if (!state) return ctx.deleteMessage().catch(() => {});
    state.awaiting_custom = false;
    await db.setState(env.DB, 0, `report_words_${user.user_id}`, JSON.stringify(state));
    return updateWordSelectionMessage(user.user_id, state, lang);
  }));

  bot.callbackQuery('r:words:submit', guarded(async (ctx, user, lang) => {
    let state;
    try { state = JSON.parse(await db.getState(env.DB, 0, `report_words_${user.user_id}`) || 'null'); } catch {}
    if (!state || nowSec() - Number(state.created_at || 0) > WORD_PICK_TTL) {
      await db.delState(env.DB, 0, `report_words_${user.user_id}`);
      return ctx.deleteMessage().catch(() => {});
    }
    return submitWordSelection(ctx, user, lang, state);
  }));

  bot.callbackQuery('r:words:skip', guarded(async (ctx, user, lang) => {
    let state;
    try { state = JSON.parse(await db.getState(env.DB, 0, `report_words_${user.user_id}`) || 'null'); } catch {}
    await db.delState(env.DB, 0, `report_words_${user.user_id}`);
    const promptId = Number(state?.prompt_message_id || ctx.callbackQuery?.message?.message_id || 0);
    if (promptId) await bot.api.deleteMessage(user.user_id, promptId).catch(() => {});
    if (sendTemporary) return sendTemporary(ctx, t(lang, 'report_words_skipped'), {}, { delaySeconds: 30, trigger: 'timer' });
    return ctx.reply(t(lang, 'report_words_skipped'));
  }));

  bot.callbackQuery('r:translate', guarded(async (ctx, user, lang) => {
    const draft = await current(user.user_id);
    if (!draft) return show(ctx, t(lang, 'report_expired'), helpers.backKb(lang));
    const loading = await ctx.reply(t(lang, 'report_translation_working'));
    try {
      const translationLang = lang === 'de' ? (['fa', 'en'].includes(user.translation_lang) ? user.translation_lang : 'en') : lang;
      draft.translation = await ai.translateMessage(env, draft.revised, translationLang);
      draft.updated_at = nowSec();
      await db.saveDraft(env.DB, draft);
      try {
        await db.addAiSupportLog(env.DB, {
          user_id: user.user_id, username: user.username, first_name: user.first_name, lang,
          question: `Translate the revised German report into ${translationLang}:\n${draft.revised}`,
          answer: draft.translation, provider: 'AI report translation',
          feature: 'report_translation', created_at: nowSec(),
        });
      } catch (logError) { console.error('manual report translation log failed', logError?.message || logError); }
      await ctx.api.deleteMessage(ctx.chat.id, loading.message_id).catch(() => {});
      return showPreview(ctx, draft, lang);
    } catch (e) {
      console.error('manual report translation retry failed', e?.message || e);
      await ctx.api.deleteMessage(ctx.chat.id, loading.message_id).catch(() => {});
      if (sendTemporary) return sendTemporary(ctx, t(lang, 'report_translation_unavailable'), {}, { trigger: 'next_action' });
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
    await deletePreviewMessages(user.user_id);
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
    const sent = await ctx.reply(t(lang, 'quiz_question', { word: q.word }), { reply_markup: kb });
    await db.setState(env.DB, 0, `quiz_message_${user.user_id}`, String(sent.message_id));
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
    const quizMessageId = Number(await db.getState(env.DB, 0, `quiz_message_${q.user_id}`) || ctx.callbackQuery.message?.message_id || 0);
    if (quizMessageId) await bot.api.deleteMessage(ctx.chat.id, quizMessageId).catch(() => {});
    await db.delState(env.DB, 0, `quiz_message_${q.user_id}`);
    if (sendTemporary) await sendTemporary(ctx, t(lang, correct ? 'quiz_correct' : 'quiz_wrong', { answer: q.correct }), {}, { delaySeconds: 30, trigger: 'timer' });
    else await ctx.reply(t(lang, correct ? 'quiz_correct' : 'quiz_wrong', { answer: q.correct }));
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
    if (!draft) return transientError(ctx, lang, 'report_expired');
    const group = await db.getUserGroup(env.DB, userId);
    if (!group || group.chat_id !== draft.chat_id) return transientError(ctx, lang, 'report_no_group');
    // A stale v2.7 channel membership must never become a report destination.
    if (typeof bot.api.getChat === 'function') {
      try {
        const target = await bot.api.getChat(group.chat_id);
        if (!['group', 'supergroup'].includes(target?.type)) {
          await db.removeGroupRegistration(env.DB, group.chat_id);
          return transientError(ctx, lang, 'report_no_group');
        }
      } catch (e) {
        console.warn('report destination could not be verified', group.chat_id, e?.description || e?.message || e);
        return transientError(ctx, lang, 'report_no_group');
      }
    }
    if (draft.date !== logic.todayTehran()) { await db.deleteDraft(env.DB, userId); return transientError(ctx, lang, 'report_expired'); }
    const limit = await db.getSettings(env.DB, draft.chat_id);
    if (draft.revised.length < limit) return transientError(ctx, lang, 'report_short', { limit, length: draft.revised.length, missing: limit - draft.revised.length });
    if (!String(draft.translation || '').trim()) return transientError(ctx, lang, 'report_translation_required');
    const hash = logic.textHash(draft.revised);
    const since = DateTime.now().setZone(logic.TEHRAN).minus({ days: 30 }).toISODate();
    if (await db.isCopy(env.DB, draft.chat_id, hash, since, userId, draft.date)) return transientError(ctx, lang, 'report_copy');
    if (await db.findReportId(env.DB, draft.chat_id, userId, draft.date)) return transientError(ctx, lang, 'report_already');

    const owner = await db.getUser(env.DB, userId);
    const displayName = owner?.first_name || owner?.username || `User ${userId}`;
    const groupMessage = `<b>📝 Report by <a href="tg://user?id=${Number(userId)}">${escHtml(displayName)}</a> ` +
      `(ID: <code>${Number(userId)}</code>)</b>\n\n${ai.toTelegramHtml(draft.revised)}`;
    let sent;
    try {
      sent = await bot.api.sendMessage(draft.chat_id, groupMessage, { parse_mode: 'HTML', disable_web_page_preview: true });
    } catch (err) {
      console.error('Failed to send report to chat', draft.chat_id, err?.description || err);
      return transientError(ctx, lang, 'ai_unavailable');
    }
    let saved = false;
    try { saved = await db.saveReport(env.DB, draft.chat_id, userId, draft.date, draft.revised, hash,
      new Date().toISOString(), draft.related ? 10 : 0, sent.message_id); }
    finally {
      if (!saved) await bot.api.deleteMessage(draft.chat_id, sent.message_id).catch(() => {});
    }
    if (!saved) return transientError(ctx, lang, 'report_already');
    await db.deleteDraft(env.DB, userId);
    await clearMode(userId);
    const storedSummaryId = Number(await db.getState(env.DB, 0, `report_preview_summary_${userId}`) || 0);
    const callbackText = String(ctx.callbackQuery?.message?.text || '');
    const legacySummaryId = /Review the revised report above|Prüfe den überarbeiteten Bericht|گزارش اصلاح‌شده را در پیام بالا بررسی/.test(callbackText)
      ? Number(ctx.callbackQuery?.message?.message_id || 0) : 0;
    const summaryId = storedSummaryId || legacySummaryId;
    if (summaryId) await bot.api.deleteMessage(userId, summaryId).catch(() => {});
    await db.delState(env.DB, 0, `report_preview_summary_${userId}`);
    // The revised report, translation and original user input remain available for comparison.
    await db.delState(env.DB, 0, `report_preview_messages_${userId}`);
    if (refreshDailyStatus) {
      try { await refreshDailyStatus(bot, env.DB, draft.chat_id); }
      catch (e) { console.error('daily status refresh after report failed', e?.message || e); }
    }
    if (sendTemporary) {
      await sendTemporary(ctx, t(lang, 'report_sent', {
        group: group.title || group.chat_id, bonus: draft.related ? t(lang, 'report_bonus') : '',
      }), {}, { delaySeconds: 30, trigger: 'timer' });
    } else {
      await ctx.reply(t(lang, 'report_sent', { group: group.title || group.chat_id,
        bonus: draft.related ? t(lang, 'report_bonus') : '' }));
    }
    try {
      const savedReportId = await db.findReportId(env.DB, draft.chat_id, userId, draft.date);
      if (savedReportId) await createAndPostComprehensionQuiz(savedReportId, draft.chat_id, draft.date, userId, draft.revised);
    } catch (e) {
      console.error('report comprehension quiz generation/post failed', e?.message || e);
    }
    await sendWordSelectionPrompt(ctx, owner || { user_id: userId }, lang, draft);
  }

  async function submitDictionarySuggestion(ctx, user, lang, word, questionText, options = {}) {
    let headword = String(word || '').trim().slice(0, 120);
    if (options.extractTerm && headword.length > 35) {
      headword = await ai.extractDictionaryTerm(env, headword);
    }
    const translation = await ai.translateWord(env, headword);
    // Preserve the learner's exact term, or the AI-selected idiom for a sentence shortcut.
    translation.word = headword;
    try {
      await db.addAiSupportLog(env.DB, {
        user_id: ctx.from.id, username: user?.username || ctx.from.username || null,
        first_name: user?.first_name || ctx.from.first_name || null, lang,
        question: questionText || `/dictionary ${word}`,
        answer: `Persian: ${translation.fa}\nEnglish: ${translation.en}\nGerman definition: ${translation.de}`,
        provider: 'AI dictionary translation', feature: 'dictionary', created_at: nowSec(),
      });
    } catch (logError) { console.error('dictionary conversation log failed', logError?.message || logError); }
    const id = await db.addDictionarySuggestion(env.DB, ctx.from.id, translation, nowSec());
    await db.logAnalyticsEvent(env.DB, 'dictionary_suggestion_submitted', {
      userId: ctx.from.id, chatId: ctx.chat?.id, properties: { suggestion_id: id, word: translation.word },
    }).catch(e => console.warn('dictionary analytics log failed', e?.message || e));
    const kb = new InlineKeyboard()
      .text('✅ Approve', `a:dy:${id}`).text('❌ Reject', `a:dx:${id}`).row()
      .text('⏳ Check later', `a:dl:${id}`).text('✏️ Edit', `a:de:${id}`);
    const suggesterName = user?.first_name || user?.username || ctx.from.first_name || ctx.from.username || `User ${ctx.from.id}`;
    const adminText = `<b>📚 Dictionary suggestion #${id}</b>\n` +
      `<b>${ai.toTelegramHtml(translation.word)}</b>\n\n🇮🇷 ${ai.toTelegramHtml(translation.fa)}\n🇬🇧 ${ai.toTelegramHtml(translation.en)}\n\n` +
      `Suggested by: <a href="tg://user?id=${Number(ctx.from.id)}">${escHtml(suggesterName)}</a> (ID <code>${Number(ctx.from.id)}</code>)`;
    for (const adminId of (helpers.adminIds?.() || [])) {
      try { await bot.api.sendMessage(adminId, adminText, { reply_markup: kb, parse_mode: 'HTML' }); }
      catch (e) { console.error('dictionary admin notification failed', adminId, e?.description || e); }
    }
    return { id, translation };
  }

  bot.command('dictionary', async (ctx) => {
    if (!ctx.from) return;
    const u = await db.upsertUser(env.DB, ctx.from.id, ctx.from.username || null, ctx.from.first_name || null)
      .then(() => db.getUser(env.DB, ctx.from.id));
    const lang = u?.lang || 'en';
    let word = String(ctx.match || '').trim();
    if (ctx.message.reply_to_message) word = ctx.message.reply_to_message.text || ctx.message.reply_to_message.caption || word;
    if (!word) return sendTemporary ? sendTemporary(ctx, t(lang, 'dictionary_usage'), {}, { trigger: 'next_action' }) : ctx.reply(t(lang, 'dictionary_usage'));
    if (word.length > 120) return sendTemporary ? sendTemporary(ctx, t(lang, 'dictionary_too_long'), {}, { trigger: 'next_action' }) : ctx.reply(t(lang, 'dictionary_too_long'));
    if (!hasCurrentConsent(u) || await db.isBotAccessBanned(env.DB, ctx.from.id)) {
      const username = String(bot.botInfo?.username || env.BOT_USERNAME || '').replace(/^@/, '');
      const link = username ? `https://t.me/${username}?start=consent` : null;
      return ctx.reply(link ? 'Please open the bot and send /start to read and accept the rules before using the dictionary.' : 'Please send /start to the bot in a private chat before using the dictionary.',
        link ? { reply_markup: new InlineKeyboard().url('Open bot', link) } : {});
    }
    const loading = await ctx.reply(t(lang, 'dictionary_working'));
    try {
      const result = await submitDictionarySuggestion(ctx, u, lang, word, `/dictionary ${word}`);
      await ctx.api.deleteMessage(ctx.chat.id, loading.message_id).catch(() => {});
      const entry = t(lang, 'dictionary_entry', {
        word: ai.toTelegramHtml(result.translation.word),
        fa: ai.toTelegramHtml(result.translation.fa),
        en: ai.toTelegramHtml(result.translation.en),
      });
      return ctx.reply(entry, { parse_mode: 'HTML' });
    } catch (e) {
      console.error('dictionary failed', e?.message || e);
      await ctx.api.deleteMessage(ctx.chat.id, loading.message_id).catch(() => {});
      return sendTemporary ? sendTemporary(ctx, t(lang, 'ai_unavailable'), {}, { trigger: 'next_action' }) : ctx.reply(t(lang, 'ai_unavailable'));
    }
  });

  // Group translation: reply with /translate, or use /translate <word or phrase>.
  bot.command('translate', async (ctx) => {
    if (!ctx.from) return;
    if (!['group', 'supergroup'].includes(ctx.chat?.type)) {
      const lang = normalizeTranslationLanguage(null, ctx.from.language_code);
      return ctx.reply(t(lang, 'translate_group_only'));
    }
    const user = await db.upsertUser(env.DB, ctx.from.id, ctx.from.username || null, ctx.from.first_name || null)
      .then(() => db.getUser(env.DB, ctx.from.id));
    const lang = normalizeTranslationLanguage(user?.lang, ctx.from.language_code);
    if (!hasCurrentConsent(user) || await db.isBotAccessBanned(env.DB, ctx.from.id)) {
      const username = String(bot.botInfo?.username || env.BOT_USERNAME || '').replace(/^@/, '');
      const link = username ? `https://t.me/${username}?start=consent` : null;
      return ctx.reply(t(lang, 'onboarding_required'),
        link ? { reply_markup: new InlineKeyboard().url(t(lang, 'b_open_bot'), link) } : {});
    }
    const source = extractTranslationSource(ctx.message, ctx.match);
    if (!source.text) return ctx.reply(t(lang, 'translate_usage'));
    if (source.text.length > 3000) return ctx.reply(t(lang, 'translate_too_long'));

    const tehranNow = DateTime.now().setZone(logic.TEHRAN);
    const tehranDayStart = tehranNow.startOf('day').toMillis();
    const tehranHourStart = tehranNow.startOf('hour').toMillis();
    const tehranMinuteStart = tehranNow.startOf('minute').toMillis();
    const [cachedFa, cachedEn] = await Promise.all([
      db.getTranslationRecord(env.DB, ctx.chat.id, source.messageId, 'fa'),
      db.getTranslationRecord(env.DB, ctx.chat.id, source.messageId, 'en'),
    ]);
    let translations = cachedFa?.translation && cachedEn?.translation
      ? { fa: cachedFa.translation, en: cachedEn.translation }
      : null;
    let loading = null;

    try {
      if (!translations) {
        const quota = await db.reserveTranslationUsage(env.DB, ctx.from.id, ctx.chat.id, {
          now: tehranNow.toMillis(),
          minuteStart: tehranMinuteStart,
          hourStart: tehranHourStart,
          dayStart: tehranDayStart,
        });
        if (!quota.allowed) {
          const key = quota.limit === 'hour' ? 'translate_rate_limit_hour'
            : quota.limit === 'day' ? 'translate_rate_limit_day' : 'translate_rate_limit_minute';
          return ctx.reply(t(lang, key));
        }

        loading = await ctx.reply(t(lang, 'translate_pair_working'));
        translations = await ai.translateMessageBoth(env, source.text);
        await Promise.all([
          db.setTranslationRecord(env.DB, ctx.chat.id, source.messageId, 'fa', translations.fa),
          db.setTranslationRecord(env.DB, ctx.chat.id, source.messageId, 'en', translations.en),
        ]);
      }

      // Each request is logged with both translations so the admin audit trail
      // records exactly what the learner received.
      try {
        await db.addAiSupportLog(env.DB, {
          user_id: ctx.from.id, username: user?.username || ctx.from.username || null,
          first_name: user?.first_name || ctx.from.first_name || null, lang,
          question: `/translate ${source.text}`,
          answer: `Persian translation:\n${translations.fa}\n\nEnglish translation:\n${translations.en}`,
          provider: cachedFa?.translation && cachedEn?.translation ? 'cached translations' : 'AI translations',
          feature: 'group_translation', created_at: nowSec(),
        });
      } catch (logError) { console.error('group translation log failed', logError?.message || logError); }

      const faParts = logic.splitMessage(String(translations.fa), 3000);
      const enParts = logic.splitMessage(String(translations.en), 3000);
      const faBlocks = faParts.map((part, index) => `${index ? '🇮🇷 <b>فارسی (ادامه)</b>' : '🇮🇷 <b>فارسی</b>'}\n\n${ai.toTelegramHtml(part)}`);
      const enBlocks = enParts.map((part, index) => `${index ? '🇬🇧 <b>English (continued)</b>' : '🇬🇧 <b>English</b>'}\n\n${ai.toTelegramHtml(part)}`);
      const faOutput = faBlocks.join('\n\n');
      const enOutput = enBlocks.join('\n\n');
      const combinedOutput = `<b>${t(lang, 'translate_pair_title')}</b>\n\n${faOutput}\n\n${enOutput}`;
      const extra = { parse_mode: 'HTML', disable_web_page_preview: true };
      if (source.text.length <= 120) {
        const actionKey = `group_translate_dictionary_${ctx.chat.id}_${source.messageId}_${ctx.from.id}`;
        await db.setState(env.DB, 0, actionKey, JSON.stringify({ word: source.text, created_at: nowSec(), lang }));
        extra.reply_markup = new InlineKeyboard().text('📚 /dictionary', `gdict:${source.messageId}`);
      }
      if (source.isReply) extra.reply_to_message_id = source.messageId;
      if (combinedOutput.length <= 3900 && faBlocks.length === 1 && enBlocks.length === 1) {
        await ctx.reply(combinedOutput, extra);
      } else {
        // Keep both translations complete; split each language into Telegram-safe chunks.
        let first = true;
        for (const block of [...faBlocks, ...enBlocks]) {
          const messageExtra = { parse_mode: 'HTML', disable_web_page_preview: true };
          if (first) {
            if (extra.reply_markup) messageExtra.reply_markup = extra.reply_markup;
            if (source.isReply) messageExtra.reply_to_message_id = source.messageId;
            first = false;
          }
          await ctx.reply(block, messageExtra);
        }
      }
    } catch (e) {
      console.error('group translation failed', e?.message || e);
      if (sendTemporary) return sendTemporary(ctx, t(lang, 'translate_failed'), {}, { trigger: 'next_action' });
      return ctx.reply(t(lang, 'translate_failed'));
    } finally {
      if (loading) await ctx.api.deleteMessage(ctx.chat.id, loading.message_id).catch(() => {});
    }
  });

  // The button is scoped to the requester and the source message. It runs the
  // same moderated /dictionary workflow without making the user type the word again.
  bot.callbackQuery(/^gdict:(\d+)$/, async (ctx) => {
    const sourceMessageId = Number(ctx.match[1]);
    const userId = Number(ctx.from?.id || 0);
    const key = `group_translate_dictionary_${ctx.chat.id}_${sourceMessageId}_${userId}`;
    const raw = await db.getState(env.DB, 0, key);
    if (!raw) {
      return ctx.answerCallbackQuery({ text: 'This dictionary action has expired or belongs to another user.' }).catch(() => {});
    }
    let request = null;
    try { request = JSON.parse(raw); } catch {}
    if (!request?.word || nowSec() - Number(request.created_at || 0) > 30 * 60) {
      await db.delState(env.DB, 0, key);
      return ctx.answerCallbackQuery({ text: 'This dictionary action has expired. Translate the message again.' }).catch(() => {});
    }
    const user = await db.upsertUser(env.DB, userId, ctx.from.username || null, ctx.from.first_name || null)
      .then(() => db.getUser(env.DB, userId));
    const lang = normalizeTranslationLanguage(user?.lang || request.lang, ctx.from.language_code);
    await ctx.answerCallbackQuery({ text: 'Adding this word to dictionary suggestions…' }).catch(() => {});
    try {
      const result = await submitDictionarySuggestion(ctx, user, lang, request.word, `/translate ${request.word} → /dictionary`, { extractTerm: true });
      await db.delState(env.DB, 0, key);
      await ctx.editMessageReplyMarkup({ reply_markup: { inline_keyboard: [] } }).catch(() => {});
      const entry = t(lang, 'dictionary_entry', {
        word: ai.toTelegramHtml(result.translation.word),
        fa: ai.toTelegramHtml(result.translation.fa),
        en: ai.toTelegramHtml(result.translation.en),
      });
      if (sendTemporary) await sendTemporary(ctx, entry, { parse_mode: 'HTML' }, { delaySeconds: 60, trigger: 'timer' });
      else await ctx.reply(entry, { parse_mode: 'HTML' });
    } catch (e) {
      console.error('group translation dictionary submission failed', e?.message || e);
      if (sendTemporary) await sendTemporary(ctx, t(lang, 'ai_unavailable'), {}, { trigger: 'next_action' });
      else await ctx.reply(t(lang, 'ai_unavailable'));
    }
  });


  async function handleComprehensionText(ctx, user, lang, text) {
    const key = `report_quiz_active_${user.user_id}`;
    const raw = await db.getState(env.DB, 0, key);
    if (!raw) return false;
    let active;
    try { active = JSON.parse(raw); } catch { await db.delState(env.DB, 0, key); return false; }
    const quizId = Number(active.quiz_id || 0);
    const quiz = await db.getReportComprehensionQuiz(env.DB, quizId);
    if (!quiz || quiz.status !== 'open' || Number(quiz.closes_at) <= nowSec()) {
      if (quiz?.status === 'open') await db.closeReportComprehensionQuiz(env.DB, quizId);
      await db.delState(env.DB, 0, key);
      await updateGroupQuizMessage(quizId, true);
      if (active.message_id) await bot.api.editMessageText(user.user_id, Number(active.message_id),
        t(lang, 'comprehension_closed'), { reply_markup: { inline_keyboard: [] } }).catch(() => {});
      return true;
    }
    const answer = String(text || '').trim();
    if (!answer) return true;
    if (answer.length > 1000) {
      await ctx.reply(t(lang, 'comprehension_check_failed'));
      return true;
    }
    const questions = parseReportQuizQuestions(quiz);
    const progress = await db.getReportComprehensionProgress(env.DB, quizId, user.user_id);
    const questionIndex = progress.length;
    const question = questions[questionIndex];
    if (!question || questionIndex >= 3) {
      await db.delState(env.DB, 0, key);
      return true;
    }
    const gradeQuestion = {
      ...question,
      expected_answer: question.expected_answer || question.options?.[Number(question.correct_index)] || '',
      accepted_answers: question.accepted_answers || [],
    };
    let grade;
    try {
      grade = await ai.gradeComprehensionAnswer(env, gradeQuestion, answer);
    } catch (e) {
      console.error('comprehension answer grading failed', quizId, e?.message || e);
      await ctx.reply(t(lang, 'comprehension_check_failed'));
      return true;
    }
    const result = await db.addReportComprehensionTextAnswer(
      env.DB, quizId, user.user_id, questionIndex, answer, grade.correct, nowSec()
    );
    if (!result.inserted) {
      await ctx.reply(t(lang, 'comprehension_already_done'));
      return true;
    }
    const expected = ai.toTelegramHtml(gradeQuestion.expected_answer);
    const feedback = grade.correct
      ? t(lang, 'comprehension_correct')
      : t(lang, 'comprehension_wrong', { answer: expected });
    if (result.completed) {
      const finalText = `${feedback}\n\n${t(lang, 'comprehension_complete', { correct: result.correct })}`;
      if (active.message_id) await bot.api.editMessageText(user.user_id, Number(active.message_id), finalText, {
        reply_markup: { inline_keyboard: [] },
      }).catch(() => {});
      await db.delState(env.DB, 0, key);
      await db.logAnalyticsEvent(env.DB, 'report_comprehension_quiz_completed', {
        userId: user.user_id, chatId: quiz.chat_id,
        properties: { quiz_id: quizId, correct: result.correct, total: 3, typed_answers: true },
      }).catch(() => {});
      await updateGroupQuizMessage(quizId, false);
      return true;
    }
    const nextIndex = result.answered;
    const nextQuestion = questions[nextIndex];
    const nextText = privateQuizQuestionText(user, nextQuestion, nextIndex, feedback);
    if (active.message_id) await bot.api.editMessageText(user.user_id, Number(active.message_id), nextText, {
      parse_mode: 'HTML',
      reply_markup: privateQuizKeyboard(quizId, nextIndex, nextQuestion, lang),
    }).catch(e => console.error('next typed comprehension question edit failed', e?.description || e?.message || e));
    await db.setState(env.DB, 0, key, JSON.stringify({
      quiz_id: quizId, message_id: Number(active.message_id || 0), question_index: nextIndex,
    }));
    return true;
  }

  // Called from the main private text handler before ordinary menu fallback.
  async function handleText(ctx, user, lang, text) {
    if (await handleComprehensionText(ctx, user, lang, text)) return true;
    const wordPick = await db.getState(env.DB, 0, `report_words_${user.user_id}`);
    if (wordPick) {
      let state;
      try { state = JSON.parse(wordPick); } catch { state = null; }
      if (!state || nowSec() - Number(state.created_at || 0) > WORD_PICK_TTL) {
        await db.delState(env.DB, 0, `report_words_${user.user_id}`);
        if (state?.prompt_message_id) await bot.api.deleteMessage(user.user_id, Number(state.prompt_message_id)).catch(() => {});
        await ctx.deleteMessage().catch(() => {});
        if (sendTemporary) await sendTemporary(ctx, t(lang, 'report_words_expired'), {}, { trigger: 'next_action' });
        return true;
      }
      if (!state.awaiting_custom) {
        await ctx.deleteMessage().catch(() => {});
        await updateWordSelectionMessage(user.user_id, state, lang, 'Please use the buttons to select words. Choose “Write your own” to add a custom phrase.');
        return true;
      }
      const phrases = normalizeWordSelectionInput(text);
      const result = addCustomReportWords(state, phrases);
      await ctx.deleteMessage().catch(() => {});
      if (!result.ok) {
        const note = result.reason === 'max' ? t(lang, 'report_words_max')
          : t(lang, 'report_words_must_be_in_report', { phrase: result.phrase || '' });
        state.awaiting_custom = false;
        await db.setState(env.DB, 0, `report_words_${user.user_id}`, JSON.stringify(state));
        await updateWordSelectionMessage(user.user_id, state, lang, note);
        return true;
      }
      state = result.state;
      await db.setState(env.DB, 0, `report_words_${user.user_id}`, JSON.stringify(state));
      await updateWordSelectionMessage(user.user_id, state, lang);
      return true;
    }
    const mode = await db.getState(env.DB, 0, `report_mode_${user.user_id}`);
    if (!mode) return false;
    if (text.length > MAX_DRAFT) {
      if (mode === 'revise') await ctx.deleteMessage().catch(() => {});
      if (sendTemporary) await sendTemporary(ctx, t(lang, 'report_too_long', { max: MAX_DRAFT }), {}, { trigger: 'next_action' });
      else await ctx.reply(t(lang, 'report_too_long', { max: MAX_DRAFT }));
      return true;
    }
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
        if (!draft) {
          await clearMode(user.user_id);
          await ctx.deleteMessage().catch(() => {});
          if (sendTemporary) await sendTemporary(ctx, t(lang, 'report_expired'), {}, { trigger: 'next_action' });
          else await ctx.reply(t(lang, 'report_expired'));
          return true;
        }
        await revise(ctx, user, lang, draft.revised, text, true);
        await ctx.deleteMessage().catch(() => {});
      } else {
        await revise(ctx, user, lang, text);
      }
    } catch (e) {
      console.error('report revision failed', e?.message || e);
      if (mode === 'revise') await ctx.deleteMessage().catch(() => {});
      if (sendTemporary) await sendTemporary(ctx, t(lang, 'ai_unavailable'), {}, { trigger: 'next_action' });
      else await ctx.reply(t(lang, 'ai_unavailable'));
    }
    return true;
  }

  return { start, showTheme, handleText, startComprehensionQuiz };
}

/** Close comprehension quizzes at Tehran midnight and freeze their group leaderboard. */
export async function closeDueReportComprehensionQuizzes(bot, database) {
  const due = await db.getDueReportComprehensionQuizzes(database, nowSec(), 100);
  for (const quiz of due) {
    const closedNow = await db.closeReportComprehensionQuiz(database, quiz.id);
    if (!closedNow) continue; // Another cron isolate or the final answer callback already closed it.
    const leaderboard = await db.getReportComprehensionLeaderboard(database, quiz.id);
    const text = renderReportQuizGroupText(quiz, leaderboard, true);
    if (quiz.group_message_id) {
      try {
        await bot.api.editMessageText(quiz.chat_id, quiz.group_message_id, text, {
          parse_mode: 'HTML', disable_web_page_preview: true,
          reply_markup: { inline_keyboard: [] },
        });
      } catch (e) {
        if (!/message is not modified/i.test(String(e?.description || e))) {
          console.error('closing comprehension quiz message failed', quiz.id, e?.description || e?.message || e);
        }
      }
    }
  }
  return due.length;
}

/** Generate and announce one theme per group immediately after the midnight report. */
export async function postDailyThemes(bot, env) {
  for (const group of await db.getAllLevelGroups(env.DB)) {
    try {
      if (typeof bot.api.getChat === 'function') {
        const target = await bot.api.getChat(group.chat_id);
        if (!['group', 'supergroup'].includes(target?.type)) {
          await db.removeGroupRegistration(env.DB, group.chat_id);
          continue;
        }
      }
      if (await db.getTheme(env.DB, group.chat_id, logic.todayTehran())) continue;
      const theme = await ai.makeTheme(env, group.level);
      await db.saveTheme(env.DB, group.chat_id, logic.todayTehran(), theme.theme, theme.prompt, nowSec());
      const themeMessage = `<b>💡 Today's writing theme:</b> ${ai.toTelegramHtml(theme.theme)}\n${ai.toTelegramHtml(theme.prompt)}\n\nWrite about it in your private AI report to earn +10 bonus points.`;
      await bot.api.sendMessage(group.chat_id, themeMessage, { parse_mode: 'HTML', disable_web_page_preview: true });
    } catch (e) { console.error(`Theme failed for chat ${group.chat_id}:`, e?.message || e); }
  }
}
