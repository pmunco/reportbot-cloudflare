import { InlineKeyboard, InputFile } from 'grammy';
import { DateTime } from 'luxon';
import * as db from './db.js';
import * as logic from './logic.js';
import * as seats from './seats.js';
import * as ai from './ai.js';
import { t, helpText, LANGS, BEGINNER_FAQ, BEGINNER_FAQ_CONTEXT } from './i18n.js';
import { replaceMessage } from './replace.js';
import { buildBackupSql, backupFile } from './backup.js';
import { refreshDailyStatus } from './status.js';
import { APP_VERSION, announcementVersion, withVersionFooter } from './release.js';
import { RULES_VERSION, WITHDRAWAL_PHRASES, hasCurrentConsent } from './consent.js';
import { rulesPdfBytes } from './rules-pdf.js';

const { LEVELS, levelLabel } = seats;

const escHtml = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const SUPPORT_WINDOW = 1800;   // seconds a user has to type the support message
const REPLY_WINDOW = 900;      // seconds an admin has to type a reply
const BCAST_WINDOW = 900;      // seconds an admin has to type the broadcast text

export function getMainMenuVisibility({ hasLevel, isMember, isQueued }) {
  const member = Boolean(isMember);
  const queued = Boolean(isQueued);
  return {
    showChooseLevel: !hasLevel,
    showChangeLevel: Boolean(hasLevel),
    showWriteReport: member && !queued,
    showQueuePosition: !member,
    showStreak: member && !queued,
    showLeaderboard: member && !queued,
  };
}

export function registerPrivate(bot, env, learning, helpers = {}) {
  const ANNOUNCE_CHANNEL = env.ANNOUNCE_CHANNEL_ID || seats.ANNOUNCE_CHANNEL;
  const isAdmin = (id) => seats.isAdminId(env, id);

  // ---------- helpers ----------
  async function getUser(ctx) {
    const f = ctx.from;
    await db.upsertUser(env.DB, f.id, f.username || null, f.first_name || null);
    return await db.getUser(env.DB, f.id);
  }

  /** Keep exactly one current panel. A stale keyboard can never edit an older screen. */
  async function show(ctx, text, kb, extra = {}) {
    const opts = { ...(kb ? { reply_markup: kb } : {}), ...extra };
    const chatId = ctx.chat.id;
    const previousId = Number(await db.getState(env.DB, chatId, 'last_screen') || 0);
    const clickedId = Number(ctx.callbackQuery?.message?.message_id || 0);
    if (ctx.callbackQuery && (!previousId || clickedId === previousId)) {
      try {
        await ctx.editMessageText(text, opts);
        await db.setState(env.DB, chatId, 'last_screen', String(clickedId));
        return;
      } catch (e) {
        if (/message is not modified/i.test(String(e?.description || e))) {
          if (clickedId) await db.setState(env.DB, chatId, 'last_screen', String(clickedId));
          return;
        }
      }
    } else if (ctx.callbackQuery && clickedId && previousId && clickedId !== previousId) {
      await ctx.api.deleteMessage(chatId, clickedId).catch(() => {});
    }
    await replaceMessage(ctx.api, env.DB, chatId, 'screen', () => ctx.reply(text, opts))
      .catch((err) => console.error('show failed', err));
  }

  const sendTemporary = (ctx, text, extra = {}, delaySeconds = 30) =>
    helpers.sendTemporary(ctx, text, extra, { delaySeconds, trigger: 'timer' });

  const sendForNextAction = (ctx, text, extra = {}) =>
    helpers.sendTemporary(ctx, text, extra, { trigger: 'next_action' });

  const backKb = (lang, backTo = 'menu') => new InlineKeyboard().text(t(lang, 'b_back'), backTo);
  const withNote = (note, text) => (note ? `${note}\n\n${text}` : text);

  function dictionarySuggestionKeyboard(id) {
    return new InlineKeyboard()
      .text('✅ Approve', `a:dy:${id}`).text('❌ Reject', `a:dx:${id}`).row()
      .text('⏳ Check later', `a:dl:${id}`).text('✏️ Edit', `a:de:${id}`);
  }

  async function dictionarySuggestionAdminText(suggestion) {
    const suggester = await db.getUser(env.DB, suggestion.user_id);
    const name = suggester?.first_name || suggester?.username || `User ${suggestion.user_id}`;
    return `<b>📚 Dictionary suggestion #${suggestion.id}</b>\n` +
      `<b>${ai.toTelegramHtml(suggestion.word)}</b>\n\n` +
      `🇮🇷 ${ai.toTelegramHtml(suggestion.meaning_fa)}\n` +
      `🇬🇧 ${ai.toTelegramHtml(suggestion.meaning_en)}\n\n` +
      `Suggested by: <a href="tg://user?id=${Number(suggestion.user_id)}">${escHtml(name)}</a> ` +
      `(ID <code>${Number(suggestion.user_id)}</code>)`;
  }

  function showLang(ctx, withBack = false, lang = 'en', backTo = 'menu') {
    const kb = new InlineKeyboard();
    for (const [code, name] of Object.entries(LANGS)) kb.text(name, `lang:${code}`);
    if (withBack) kb.row().text(t(lang, 'b_back'), backTo);
    return show(ctx, t('en', 'pick_lang'), kb);
  }

  async function showTranslationLanguage(ctx, user, returnTo = 'onboarding', note = '') {
    await db.setState(env.DB, 0, `translation_lang_return_${user.user_id}`, returnTo);
    const kb = new InlineKeyboard()
      .text(`${user.translation_lang === 'fa' ? '✅' : '🇮🇷'} فارسی`, 'tlang:fa')
      .text(`${user.translation_lang === 'en' ? '✅' : '🇬🇧'} English`, 'tlang:en');
    if (returnTo === 'settings') kb.row().text(t(user.lang, 'b_back'), 'settings');
    return show(ctx, withNote(note, t(user.lang || 'de', 'translation_language_prompt')), kb);
  }

  async function sendRulesPdf(ctx, user, force = false) {
    const sentKey = `rules_pdf_sent_${RULES_VERSION}_${user.user_id}`;
    const previousRaw = await db.getState(env.DB, 0, sentKey);
    if (!force && previousRaw) return false;
    if (force && previousRaw) {
      let previousIds = [];
      try {
        const parsed = JSON.parse(previousRaw);
        previousIds = Array.isArray(parsed) ? parsed.map(Number) : [Number(previousRaw)];
      } catch { previousIds = [Number(previousRaw)]; }
      await Promise.all(previousIds.filter(Number.isSafeInteger).map(id => ctx.api.deleteMessage(user.user_id, id).catch(() => {})));
    }
    const document = new InputFile(rulesPdfBytes(), 'Strenger-Lehrer-Rules-EN-FA.pdf');
    const sent = await ctx.replyWithDocument(document, { caption: t(user.lang || 'en', 'rules_pdf_caption') });
    if (sent?.message_id) await db.setState(env.DB, 0, sentKey, JSON.stringify([Number(sent.message_id)]));
    return true;
  }

  async function openPendingQuiz(ctx, user) {
    const pending = Number(await db.getState(env.DB, 0, `pending_report_quiz_${user.user_id}`) || 0);
    if (pending && learning?.startComprehensionQuiz) {
      await db.delState(env.DB, 0, `pending_report_quiz_${user.user_id}`);
      return learning.startComprehensionQuiz(ctx, user, pending);
    }
    return showMenu(ctx, user);
  }

  async function finishLanguageSelection(ctx, user, note = '') {
    if (!hasCurrentConsent(user)) return showRules(ctx, user, true, note);
    if (user.lang === 'de' && !['fa', 'en'].includes(user.translation_lang)) {
      const langReturn = await db.getState(env.DB, 0, `lang_return_${user.user_id}`);
      return showTranslationLanguage(ctx, user, langReturn === 'settings' ? 'settings' : 'onboarding', note);
    }
    const inChannel = await checkChannelMembership(ctx, user.user_id);
    if (!inChannel) return showChannelJoin(ctx, user, note);
    const returnTo = await db.getState(env.DB, 0, `lang_return_${user.user_id}`);
    await db.delState(env.DB, 0, `lang_return_${user.user_id}`);
    if (returnTo === 'settings') return showSettings(ctx, user, note);
    if (await db.getState(env.DB, 0, `pending_report_quiz_${user.user_id}`)) return openPendingQuiz(ctx, user);
    return showMenu(ctx, user, note);
  }

  async function showRules(ctx, user, withAccept, note = '') {
    const accepted = hasCurrentConsent(user);
    if (withAccept && !accepted) {
      try { await sendRulesPdf(ctx, user, false); }
      catch (e) {
        console.error('rules PDF delivery failed', e?.description || e?.message || e);
        return show(ctx, `${withNote(note, t(user.lang, 'rules_pdf_intro'))}\n\n⚠️ ${t(user.lang, 'rules_pdf_send_failed')}`,
          new InlineKeyboard().text(t(user.lang, 'b_back'), 'menu'));
      }
      const kb = new InlineKeyboard()
        .text(t(user.lang, 'b_rules_pdf'), 'rules:pdf').row()
        .text(t(user.lang, 'rules_btn'), 'rules:ok');
      return show(ctx, withNote(note, t(user.lang, 'rules_pdf_intro')), kb);
    }

    const kb = new InlineKeyboard()
      .text(t(user.lang, 'b_rules_pdf'), 'rules:pdf').row()
      .text(t(user.lang, 'b_withdraw_consent'), 'rules:withdraw').row()
      .text(t(user.lang, 'b_back'), 'menu');
    return show(ctx, withNote(note, t(user.lang, 'rules_summary')), kb);
  }

  async function beginConsentWithdrawal(ctx, user) {
    const lang = user.lang || 'en';
    const kb = new InlineKeyboard()
      .text(t(lang, 'b_continue'), 'withdraw:begin')
      .text(t(lang, 'b_cancel'), 'withdraw:cancel').row()
      .text(t(lang, 'b_back'), 'rules');
    return show(ctx, t(lang, 'withdraw_warning'), kb, { parse_mode: 'HTML' });
  }

  async function removeUserFromAllGroups(userId, reason, adminId = 0) {
    await db.removeFromQueue(env.DB, userId);
    for (const invite of await db.getActiveInvitesForUser(env.DB, userId)) {
      try { await bot.api.revokeChatInviteLink(invite.chat_id, invite.link); } catch {}
      await db.setInviteStatus(env.DB, invite.link, 'revoked');
    }
    const groups = await db.getUserGroups(env.DB, userId);
    for (const group of groups) {
      const existingBan = await db.getGroupBan(env.DB, group.chat_id, userId);
      if (!existingBan?.is_active) await db.banGroupMember(env.DB, group.chat_id, userId, adminId, reason);
      try { await bot.api.banChatMember(group.chat_id, userId); }
      catch (e) {
        await seats.notifyAdmins(bot, env,
          `⚠️ Could not remove user ${userId} from group ${group.chat_id}: ${escHtml(e?.description || e?.message || e)}`, { parse_mode: 'HTML' });
      }
      await db.removeMember(env.DB, group.chat_id, userId);
      if (group.level !== seats.EXCL) await seats.fillSeats(bot, env, group.level).catch(() => {});
      if (helpers.refreshDailyStatus) await helpers.refreshDailyStatus(bot, env.DB, group.chat_id).catch(() => {});
    }
    await db.updateUser(env.DB, userId, { level: null });
    return groups;
  }

  async function completeConsentWithdrawal(ctx, user) {
    const now = seats.nowSec();
    await db.logEvent(env.DB, 'consent_withdrawn', null, user.user_id).catch(() => {});
    await db.logAnalyticsEvent(env.DB, 'consent_withdrawn', { userId: user.user_id }).catch(() => {});
    await db.updateUser(env.DB, user.user_id, {
      rules_ok: 0,
      consent_withdrawn_at: now,
      level: null,
    });
    await db.setBotAccessBan(env.DB, user.user_id, 0, 'consent_withdrawal');
    await db.delState(env.DB, 0, `consent_withdrawal_${user.user_id}`);
    await removeUserFromAllGroups(user.user_id, 'consent_withdrawal', 0);
    await db.delState(env.DB, 0, `pending_report_quiz_${user.user_id}`);
    await ctx.reply(t(user.lang || 'en', 'withdraw_success'));
    await seats.notifyAdmins(bot, env,
      `⚠️ Consent withdrawn: ${escHtml(user.first_name || user.username || String(user.user_id))} (ID <code>${user.user_id}</code>). Access disabled and group removals processed.`,
      { parse_mode: 'HTML' });
  }
  async function showMenu(ctx, user, note = '') {
    const quizMessageId = Number(await db.getState(env.DB, 0, `quiz_message_${user.user_id}`) || 0);
    if (quizMessageId) await ctx.api.deleteMessage(user.user_id, quizMessageId).catch(() => {});
    await db.delState(env.DB, 0, `quiz_message_${user.user_id}`);
    const activeWordPrompt = await db.getState(env.DB, 0, `report_words_${user.user_id}`);
    if (activeWordPrompt) {
      try {
        const wordState = JSON.parse(activeWordPrompt);
        if (wordState?.prompt_message_id) await ctx.api.deleteMessage(user.user_id, Number(wordState.prompt_message_id)).catch(() => {});
      } catch {}
    }
    await Promise.all(['ai_support_', 'report_mode_', 'support_', 'report_words_'].map(prefix => db.delState(env.DB, 0, prefix + user.user_id)));
    const lang = user.lang || 'en';
    const [groups, queueRow] = await Promise.all([
      db.getUserGroups(env.DB, user.user_id),
      db.getQueueRow(env.DB, user.user_id),
    ]);
    const visibility = getMainMenuVisibility({
      hasLevel: Boolean(user.level),
      isMember: groups.length > 0,
      isQueued: Boolean(queueRow),
    });
    const kb = new InlineKeyboard();

    // Report and group-stat actions are reserved for active members who are not queued.
    if (visibility.showWriteReport) kb.text(t(lang, 'b_report'), 'r:start').row();

    if (visibility.showChooseLevel) kb.text(t(lang, 'b_level'), 'lvl');
    else if (visibility.showChangeLevel) kb.text(t(lang, 'b_change'), 'chg');
    if (visibility.showQueuePosition) kb.text(t(lang, 'b_queue'), 'qpos').row();
    else if (visibility.showChooseLevel || visibility.showChangeLevel) kb.row();
    if (visibility.showStreak && visibility.showLeaderboard) {
      kb.text(t(lang, 'b_streak'), 'streak').text(t(lang, 'b_lb'), 'lb').row();
    }
    kb.text(t(lang, 'b_settings'), 'settings').text(t(lang, 'b_help'), 'help').row();
    if (isAdmin(ctx.from.id)) kb.text('🛠 Admin panel', 'a:menu').row();
    return show(ctx, withNote(note, t(lang, 'menu')), kb);
  }

  async function showSettings(ctx, user, note = '') {
    const lang = user.lang || 'en';
    const kb = new InlineKeyboard()
      .text(t(lang, 'b_rem', { state: t(lang, user.reminders ? 'on' : 'off') }), 'rem').row()
      .text(t(lang, 'b_lang'), 'langmenu').row();
    if (lang === 'de') kb.text(t(lang, 'b_translation_language', { language: user.translation_lang === 'fa' ? 'فارسی' : 'English' }), 'translationlangmenu').row();
    if (user.level) kb.text(t(lang, 'b_change'), 'chg_settings').row();
    kb.text(t(lang, 'b_back'), 'menu');
    return show(ctx, withNote(note, t(lang, 'settings_title')), kb);
  }

  async function showHelpMenu(ctx, lang) {
    const kb = new InlineKeyboard()
      .text(t(lang, 'b_faq'), 'faq').row()
      .text(t(lang, 'b_help_guide'), 'help:guide').text(t(lang, 'b_rules'), 'rules').row()
      .text(t(lang, 'b_contact_admin'), 'sup').row()
      .text(t(lang, 'b_back'), 'menu');
    return show(ctx, `${t(lang, 'b_help')}\n\n${t(lang, 'help_menu_prompt')}`, kb);
  }

  function faqKeyboard(lang) {
    const questions = BEGINNER_FAQ[lang] || BEGINNER_FAQ.en;
    const kb = new InlineKeyboard().text(t(lang, 'b_ai_support'), 'ai_support').row();
    questions.forEach((question, index) => {
      const label = `${index + 1}. ${question}`;
      kb.text(label.length > 62 ? `${label.slice(0, 59)}…` : label, `faqq:${index}`).row();
    });
    kb.text(t(lang, 'b_ask_question'), 'faq:ask').row()
      .text(t(lang, 'b_back'), 'help');
    return kb;
  }

  async function showFaqMenu(ctx, user, lang = user.lang || 'en') {
    const intro = t(lang, 'faq');
    return show(ctx, `${t(lang, 'faq_title')}\n\n${intro}`, faqKeyboard(lang));
  }

  async function openAiSupport(ctx, user, lang = user.lang || 'en') {
    const banned = isAdmin(user.user_id) ? false : await db.isGroqBanned(env.DB, user.user_id);
    if (banned) return show(ctx, t(lang, 'ai_banned'), new InlineKeyboard().text(t(lang, 'b_back'), 'help'));
    await Promise.all(['report_mode_', 'support_', 'report_words_'].map(prefix => db.delState(env.DB, 0, prefix + user.user_id)));
    await db.setState(env.DB, 0, `ai_support_${user.user_id}`, String(seats.nowSec()));
    await db.logAnalyticsEvent(env.DB, 'ai_support_started', { userId: user.user_id }).catch(e => console.warn('AI support analytics log failed', e?.message || e));
    const kb = new InlineKeyboard()
      .text(t(lang, 'b_clear_chat'), 'ai_support:clear').row()
      .text(t(lang, 'b_back'), 'help');
    return show(ctx, `${t(lang, 'ai_support_title')}\n\n${t(lang, 'ai_support_prompt')}`, kb);
  }

  async function answerSupportQuestion(ctx, user, question, feature = 'ai_support') {
    const lang = user.lang || 'en';
    const text = String(question || '').trim().slice(0, 4000);
    if (!text) return openAiSupport(ctx, user, lang);
    // Switching into AI Support/FAQ must leave any report or admin-support input mode.
    await Promise.all(['report_mode_', 'support_', 'report_words_'].map(prefix => db.delState(env.DB, 0, prefix + user.user_id)));
    const banned = isAdmin(user.user_id) ? false : await db.isGroqBanned(env.DB, user.user_id);
    if (banned) return show(ctx, t(lang, 'ai_banned'), new InlineKeyboard().text(t(lang, 'b_back'), 'help'));

    let answer = '';
    let provider = 'unavailable';
    try {
      if (ai.isAdminOnlySupportQuestion(text)) {
        const answers = {
          en: 'That option is not part of the regular user features. Please return to Help to see the features available to you.',
          de: 'Diese Option gehört nicht zu den normalen Nutzerfunktionen. Gehe bitte zurück zu Help, um die verfügbaren Funktionen zu sehen.',
          fa: 'این مورد جزو امکانات کاربران عادی نیست. برای دیدن قابلیت‌هایی که در اختیار شماست، به بخش Help برگردید.',
        };
        answer = answers[lang] || answers.en;
        provider = 'policy';
      } else {
        const [storedFaq, channelMessages, history] = await Promise.all([
          db.getFAQ(env.DB),
          ai.getLastChannelMessages(env),
          db.getGroqChatHistory(env.DB, user.user_id),
        ]);
        const faq = [...BEGINNER_FAQ_CONTEXT, ...(storedFaq || [])];
        const userLevel = user.level || null;
        const result = await ai.groqSupportChat(env, lang, userLevel, user.user_id, text, faq, channelMessages, history);
        provider = result.provider || 'AI';
        answer = String(result.response || '').trim();
        if (!answer) throw new Error('AI Support returned an empty answer.');

        const abuse = ai.detectAbuse(text, answer);
        if (abuse.detected) {
          await db.logGroqAbuse(env.DB, user.user_id, text, answer, abuse.reason);
          const displayName = user.first_name || user.username || `User ${user.user_id}`;
          const adminNote = `🚨 <b>ABUSE DETECTED</b>\nUser: <a href="tg://user?id=${Number(user.user_id)}">${escHtml(displayName)}</a> (ID <code>${Number(user.user_id)}</code>)\nReason: ${escHtml(abuse.reason)}\nUser msg: ${escHtml(text.slice(0, 200))}\nBot response: ${escHtml(answer.slice(0, 200))}`;
          for (const adminId of seats.adminIds(env)) {
            try {
              const adminKb = new InlineKeyboard()
                .text('🚫 Ban from AI', `a:ai:ban:${user.user_id}`)
                .text('⚠️ Warn Only', `a:ai:warn:${user.user_id}`).row()
                .text('✅ Dismiss', `a:ai:dismiss:${user.user_id}`);
              await bot.api.sendMessage(adminId, adminNote, { reply_markup: adminKb, parse_mode: 'HTML' });
            } catch (e) { console.error('Admin notify failed', adminId, e?.description || e); }
          }
          answer = {
            en: '⚠️ I cannot help with that request. An admin has been notified.',
            de: '⚠️ Bei dieser Anfrage kann ich nicht helfen. Ein Admin wurde informiert.',
            fa: '⚠️ نمی‌توانم به این درخواست کمک کنم. ادمین مطلع شد.',
          }[lang] || '⚠️ I cannot help with that request. An admin has been notified.';
        }
      }
    } catch (e) {
      console.error('AI support response failed', e?.message || e);
      answer = t(lang, 'ai_support_error');
      provider = 'unavailable';
    }

    // The audit table is the durable source of truth for AI Q&A. Do not show
    // an answer if its question/answer pair could not be saved to D1.
    try {
      await db.addAiSupportLog(env.DB, {
        user_id: user.user_id, username: user.username, first_name: user.first_name,
        lang, question: text, answer, provider, feature, created_at: seats.nowSec(),
      });
    } catch (logError) {
      console.error('AI Support audit log failed', logError?.message || logError);
      await db.delState(env.DB, 0, `ai_support_${user.user_id}`).catch(() => {});
      await seats.notifyAdmins(bot, env,
        `⚠️ AI Q&A could not be saved to D1. No answer was delivered. User ID: ${user.user_id}; feature: ${feature}.`);
      return show(ctx, t(lang, 'ai_support_log_failed'),
        new InlineKeyboard().text(t(lang, 'b_back'), 'faq'));
    }
    // Recent context is also persisted, but the complete audit rows above are
    // retained independently of the 20-message context window or Clear Chat.
    await db.addGroqChatMessage(env.DB, user.user_id, 'user', text).catch(e => console.warn('AI Support user context save failed', e?.message || e));
    await db.addGroqChatMessage(env.DB, user.user_id, 'assistant', answer).catch(e => console.warn('AI Support answer context save failed', e?.message || e));
    await db.setState(env.DB, 0, `ai_support_${user.user_id}`, String(seats.nowSec())).catch(e => console.warn('AI Support mode save failed', e?.message || e));
    await db.logAnalyticsEvent(env.DB, 'ai_support_exchange', {
      userId: user.user_id, properties: { feature, provider, language: lang },
    }).catch(e => console.warn('AI Support analytics save failed', e?.message || e));

    const kb = new InlineKeyboard()
      .text(t(lang, 'b_clear_chat'), 'ai_support:clear').row()
      .text(t(lang, 'b_ask_question'), 'faq:ask').row()
      .text(t(lang, 'b_back'), 'help');
    return show(ctx, ai.toTelegramHtml(answer), kb, { parse_mode: 'HTML', disable_web_page_preview: true });
  }

  // Check if user is member of announcements channel
  async function checkChannelMembership(ctx, userId) {
    try {
      const member = await ctx.api.getChatMember(ANNOUNCE_CHANNEL, userId);
      return ['member', 'administrator', 'creator'].includes(member.status);
    } catch (e) {
      console.error('checkChannelMembership failed', e?.description || e);
      return false;
    }
  }

  // Returns the user when language + rules + channel are done, otherwise starts onboarding and returns null
  async function gate(ctx) {
    const user = await getUser(ctx);
    if (user.consent_withdrawn_at) { await show(ctx, t(user.lang || 'en', 'consent_withdrawn_blocked')); return null; }
    if (await db.isBotAccessBanned(env.DB, user.user_id)) { await show(ctx, t(user.lang || 'en', 'bot_access_banned')); return null; }
    if (!user.lang) { await showLang(ctx); return null; }
    if (!hasCurrentConsent(user)) { await showRules(ctx, user, true); return null; }
    if (user.lang === 'de' && !['fa', 'en'].includes(user.translation_lang)) {
      await showTranslationLanguage(ctx, user, 'onboarding');
      return null;
    }
    const inChannel = await checkChannelMembership(ctx, user.user_id);
    if (!inChannel) { await showChannelJoin(ctx, user); return null; }
    return user;
  }

  async function showChannelJoin(ctx, user, note = '') {
    const kb = new InlineKeyboard()
      .url(t(user.lang, 'b_join_channel'), `https://t.me/${String(env.ANNOUNCE_CHANNEL_USERNAME || seats.ANNOUNCE_CHANNEL).replace('@', '')}`)
      .row()
      .text(t(user.lang, 'b_confirm_channel'), 'channel:confirm');
    const text = `${note ? `${note}\n\n` : ''}${t(user.lang, 'channel_join_title')}\n\n${t(user.lang, 'channel_join_text')}`;
    return show(ctx, text, kb);
  }

  const guarded = (fn) => async (ctx) => {
    await ctx.answerCallbackQuery?.().catch(() => {});
    // Admins can use Help and AI Support without completing ordinary-user onboarding.
    const user = isAdmin(ctx.from.id) ? await getUser(ctx) : await gate(ctx);
    if (!user) return;
    const readyUser = { ...user, lang: user.lang || 'en' };
    return fn(ctx, readyUser, readyUser.lang);
  };

  function levelKb(prefix, lang, backTo = 'menu') {
    const kb = new InlineKeyboard();
    for (const [k, label] of Object.entries(LEVELS)) kb.text(label, `${prefix}:${k}`);
    kb.row().text(t(lang, 'b_back'), backTo);
    return kb;
  }

  const queueKb = (lang) => new InlineKeyboard()
    .text(t(lang, 'b_leave_queue'), 'qleave').row()
    .text(t(lang, 'b_back'), 'menu');

  async function reportSeatResult(ctx, lang, res) {
    if (res.status === 'cooldown') return show(ctx, t(lang, 'cooldown', { days: res.days }), backKb(lang));
    if (res.status === 'banned') return show(ctx, t(lang, 'group_banned'), backKb(lang));
    if (res.status === 'invited') return show(ctx, t(lang, 'invite_sent'), backKb(lang));
    if (res.status === 'member') return show(ctx, t(lang, 'already_member', { level: levelLabel(res.level) }), backKb(lang));
    if (res.status === 'queued') {
      const key = res.already ? 'already_queued' : 'queued';
      return show(ctx, t(lang, key, { level: levelLabel(res.level), pos: res.pos }), queueKb(lang));
    }
  }

  const denyAdmin = (ctx) => {
    const name = ctx.from.first_name || ctx.from.username || `User ${ctx.from.id}`;
    return ctx.reply(
      `⛔ Admin only.\nYour account: <a href="tg://user?id=${Number(ctx.from.id)}">${escHtml(name)}</a> (ID <code>${Number(ctx.from.id)}</code>)\n` +
      '(If this is you: set the ADMIN_ID secret to this number and redeploy.)', { parse_mode: 'HTML' });
  };

  // ---------- commands that work everywhere ----------
  bot.command('id', async (ctx) => {
    if (!ctx.from) return;
    const name = ctx.from.first_name || ctx.from.username || `User ${ctx.from.id}`;
    await replaceMessage(ctx.api, env.DB, ctx.chat.id, 'note', () => ctx.reply(
      `Your account: <a href="tg://user?id=${Number(ctx.from.id)}">${escHtml(name)}</a> (ID <code>${Number(ctx.from.id)}</code>)`,
      { parse_mode: 'HTML' }));
  });

  async function dmThenNote(ctx, lang, sendFn) {
    try {
      await sendFn(ctx.api);
      await replaceMessage(ctx.api, env.DB, ctx.chat.id, 'note', () => ctx.reply(t(lang, 'dm_ok')));
    } catch {
      await replaceMessage(ctx.api, env.DB, ctx.chat.id, 'note',
        () => ctx.reply(t(lang, 'dm_fail', { bot: ctx.me.username })));
    }
  }

  bot.command('help', async (ctx) => {
    if (!ctx.from) return;
    const u = await db.getUser(env.DB, ctx.from.id);
    if (ctx.chat.type === 'private') {
      const lang = u?.lang || 'en';
      await db.delState(env.DB, 0, `ai_support_${ctx.from.id}`);
      return showHelpMenu(ctx, lang);
    }
    const lang = u?.lang || 'de';
    let includeAdmin = isAdmin(ctx.from.id);
    if (!includeAdmin && ['group', 'supergroup'].includes(ctx.chat.type)) {
      try {
        const member = await ctx.api.getChatMember(ctx.chat.id, ctx.from.id);
        includeAdmin = member.status === 'administrator' || member.status === 'creator';
      } catch { /* do not expose admin commands if Telegram cannot verify the role */ }
    }
    await replaceMessage(ctx.api, env.DB, ctx.chat.id, 'help', () => ctx.reply(helpText(lang, includeAdmin)));
  });

  async function infoCommand(ctx, kind) {
    if (!ctx.from) return;
    if (ctx.chat.type === 'private') {
      const user = await gate(ctx);
      if (!user) return;
      return kind === 'rules' ? showRules(ctx, user, false) : showFaqMenu(ctx, user, user.lang);
    }
    const u = await db.getUser(env.DB, ctx.from.id);
    const lang = u?.lang || 'en';
    await dmThenNote(ctx, lang, async (api) => {
      if (kind === 'rules') {
        const sentDocument = await api.sendDocument(ctx.from.id, new InputFile(rulesPdfBytes(), 'Strenger-Lehrer-Rules-EN-FA.pdf'), {
          caption: t(lang, 'rules_pdf_caption'),
        });
        if (sentDocument?.message_id) {
          const key = `rules_pdf_sent_${RULES_VERSION}_${ctx.from.id}`;
          const existing = await db.getState(env.DB, 0, key);
          let ids = [];
          try {
            const parsed = JSON.parse(existing || '[]');
            ids = Array.isArray(parsed) ? parsed.map(Number) : [Number(existing)];
          } catch { ids = [Number(existing)]; }
          ids = [...new Set([...ids.filter(Number.isSafeInteger), Number(sentDocument.message_id)])];
          await db.setState(env.DB, 0, key, JSON.stringify(ids));
        }
        const accepted = hasCurrentConsent(u);
        const keyboard = accepted
          ? new InlineKeyboard().text(t(lang, 'b_rules_pdf'), 'rules:pdf').row()
            .text(t(lang, 'b_withdraw_consent'), 'rules:withdraw').row().text(t(lang, 'b_back'), 'menu')
          : new InlineKeyboard().text(t(lang, 'rules_btn'), 'rules:ok');
        return api.sendMessage(ctx.from.id, t(lang, accepted ? 'rules_summary' : 'rules_pdf_intro'), { reply_markup: keyboard });
      }
      return replaceMessage(api, env.DB, ctx.from.id, 'screen',
        () => api.sendMessage(ctx.from.id, t(lang, 'faq'), { reply_markup: faqKeyboard(lang) }));
    });
  }
  bot.command('rules', (ctx) => infoCommand(ctx, 'rules'));
  bot.command('faq', (ctx) => infoCommand(ctx, 'faq'));


  // Translation commands
  async function handleTranslate(ctx, targetLang) {
    const user = await db.upsertUser(env.DB, ctx.from.id, ctx.from.username || null, ctx.from.first_name || null)
      .then(() => db.getUser(env.DB, ctx.from.id));
    const lang = user?.lang || (ctx.from?.language_code?.startsWith('de') ? 'de' :
                 ctx.from?.language_code?.startsWith('fa') ? 'fa' : 'en');
    if (!hasCurrentConsent(user) || await db.isBotAccessBanned(env.DB, ctx.from.id)) {
      const username = String(bot.botInfo?.username || env.BOT_USERNAME || '').replace(/^@/, '');
      const link = username ? `https://t.me/${username}?start=consent` : null;
      return ctx.reply(t(lang, 'onboarding_required'),
        link ? { reply_markup: new InlineKeyboard().url(t(lang, 'b_open_bot'), link) } : {});
    }

    if (!ctx.message?.reply_to_message) {
      return ctx.reply(t(lang, 'translate_usage'));
    }
    
    const sourceMsg = ctx.message.reply_to_message;
    const sourceText = sourceMsg.text || sourceMsg.caption || '';
    if (!sourceText) {
      return ctx.reply(t(lang, 'translate_no_text'));
    }
    
    const langLabel = targetLang === 'en' ? 'English' : 'Persian';
    const targetLangCode = targetLang === 'en' ? 'en' : 'fa';
    
    // Check deduplication (24h Tehran day)
    const existing = await db.getTranslationRecord(env.DB, ctx.chat.id, sourceMsg.message_id, targetLangCode);
    if (existing) {
      return ctx.reply(ai.toTelegramHtml(t(lang, 'translate_already', { lang: langLabel, translation: existing.translation.slice(0, 3900) })), { parse_mode: 'HTML' });
    }
    
    // Rate limits
    const now = DateTime.now().setZone('Asia/Tehran');
    const tehranDayStart = now.startOf('day').toMillis();
    const tehranHourStart = now.startOf('hour').toMillis();
    const tehranMinuteStart = now.startOf('minute').toMillis();
    
    const [userMinuteCount, groupCount, dayCount] = await Promise.all([
      db.getUserTranslationCount(env.DB, ctx.from.id, tehranMinuteStart), // per-minute
      (ctx.chat.type === 'group' || ctx.chat.type === 'supergroup') 
        ? db.getGroupTranslationCount(env.DB, ctx.chat.id, tehranHourStart)
        : Promise.resolve(0),
      db.getUserTranslationCount(env.DB, ctx.from.id, tehranDayStart) // per-day
    ]);
    
    if (userMinuteCount >= 10) {
      return ctx.reply(t(lang, 'translate_rate_limit_minute'));
    }
    if (groupCount >= 50) {
      return ctx.reply(t(lang, 'translate_rate_limit_hour'));
    }
    if (dayCount >= 200) {
      return ctx.reply(t(lang, 'translate_rate_limit_day'));
    }
    
    const loading = await ctx.reply(t(lang, 'translate_working', { lang: langLabel }));
    
    try {
      const translation = await ai.translateMessage(env, sourceText, targetLangCode);
      
      // Save record
      await db.setTranslationRecord(env.DB, ctx.chat.id, sourceMsg.message_id, targetLangCode, translation);
      await db.incrementTranslationCount(env.DB, ctx.from.id);
      if (ctx.chat.type === 'group' || ctx.chat.type === 'supergroup') {
        await db.incrementGroupTranslationCount(env.DB, ctx.chat.id);
      }
      
      return ctx.reply(ai.toTelegramHtml(t(lang, 'translate_result', { lang: langLabel, translation: translation.slice(0, 3900) })), { parse_mode: 'HTML' });
    } catch (e) {
      console.error('Translation failed', e);
      return ctx.reply(t(lang, 'translate_failed'));
    }
  }
  
  bot.command('translate-e', (ctx) => handleTranslate(ctx, 'en'));
  bot.command('translate-f', (ctx) => handleTranslate(ctx, 'fa'));

  // ---------- onboarding ----------
  bot.chatType('private').command('start', async (ctx) => {
    const noticeId = Number(await db.getState(env.DB, ctx.from.id, 'deployment_notice_message_id') || 0);
    if (noticeId) await ctx.api.deleteMessage(ctx.chat.id, noticeId).catch(() => {});
    await db.delState(env.DB, ctx.chat.id, 'deployment_notice_message_id');
    const payload = String(ctx.match || '').trim();
    const quizMatch = payload.match(/^quiz_(\d{1,12})$/);
    if (quizMatch) await db.setState(env.DB, 0, `pending_report_quiz_${ctx.from.id}`, quizMatch[1]);
    const user = await getUser(ctx);
    if (user.consent_withdrawn_at) return ctx.reply(t(user.lang || 'en', 'consent_withdrawn_blocked'));
    if (await db.isBotAccessBanned(env.DB, user.user_id)) return ctx.reply(t(user.lang || 'en', 'bot_access_banned'));
    if (!user.lang) return showLang(ctx);
    if (!hasCurrentConsent(user)) return showRules(ctx, user, true);
    if (user.lang === 'de' && !['fa', 'en'].includes(user.translation_lang)) return showTranslationLanguage(ctx, user, 'onboarding');
    const inChannel = await checkChannelMembership(ctx, user.user_id);
    if (!inChannel) return showChannelJoin(ctx, user);
    if (await db.getState(env.DB, 0, `pending_report_quiz_${user.user_id}`)) return openPendingQuiz(ctx, user);
    return showMenu(ctx, user);
  });

  bot.callbackQuery(/^lang:(fa|en|de)$/, async (ctx) => {
    await ctx.answerCallbackQuery().catch(() => {});
    await getUser(ctx);
    const lang = ctx.match[1];
    // The translation target is a separate preference. Changing the bot UI
    // language must not erase a German user's previously selected target.
    await db.updateUser(env.DB, ctx.from.id, { lang });
    const user = await db.getUser(env.DB, ctx.from.id);
    const note = t(lang, 'lang_set');
    return finishLanguageSelection(ctx, user, note);
  });

  bot.callbackQuery(/^tlang:(fa|en)$/, async (ctx) => {
    await ctx.answerCallbackQuery().catch(() => {});
    const user = await getUser(ctx);
    if (user.lang !== 'de') return showMenu(ctx, user);
    const translationLang = ctx.match[1];
    await db.updateUser(env.DB, user.user_id, { translation_lang: translationLang });
    await db.logAnalyticsEvent(env.DB, 'translation_language_selected', {
      userId: user.user_id, properties: { ui_language: 'de', translation_language: translationLang },
    }).catch(e => console.warn('translation preference analytics log failed', e?.message || e));
    const updated = await db.getUser(env.DB, user.user_id);
    const returnTo = await db.getState(env.DB, 0, `translation_lang_return_${user.user_id}`);
    await db.delState(env.DB, 0, `translation_lang_return_${user.user_id}`);
    const note = t(updated.lang, 'translation_language_saved');
    if (returnTo === 'settings') {
      await db.delState(env.DB, 0, `lang_return_${user.user_id}`);
      return showSettings(ctx, updated, note);
    }
    return finishLanguageSelection(ctx, updated, note);
  });

  bot.callbackQuery('rules:ok', async (ctx) => {
    await ctx.answerCallbackQuery().catch(() => {});
    const user = await getUser(ctx);
    if (!user.lang) return showLang(ctx);
    const pdfStateKey = `rules_pdf_sent_${RULES_VERSION}_${user.user_id}`;
    const pdfSent = await db.getState(env.DB, 0, pdfStateKey);
    if (!pdfSent) return showRules(ctx, user, true);
    // Remove every onboarding copy as soon as the user explicitly accepts.
    let pdfIds = [];
    try {
      const parsed = JSON.parse(pdfSent);
      pdfIds = Array.isArray(parsed) ? parsed.map(Number) : [Number(pdfSent)];
    } catch { pdfIds = [Number(pdfSent)]; }
    await Promise.all(pdfIds.filter(Number.isSafeInteger).map(id => ctx.api.deleteMessage(user.user_id, id).catch(() => {})));
    await db.delState(env.DB, 0, pdfStateKey);
    const consentedAt = seats.nowSec();
    await db.updateUser(env.DB, user.user_id, {
      rules_ok: 1,
      consent_version: RULES_VERSION,
      consented_at: consentedAt,
      consent_withdrawn_at: null,
    });
    const updated = { ...user, rules_ok: 1, consent_version: RULES_VERSION, consented_at: consentedAt, consent_withdrawn_at: null };
    await db.logAnalyticsEvent(env.DB, 'rules_consent_accepted', {
      userId: user.user_id, properties: { rules_version: RULES_VERSION, language: user.lang },
    }).catch(e => console.warn('consent analytics failed', e?.message || e));
    return finishLanguageSelection(ctx, updated, t(user.lang, 'rules_accepted'));
  });

  bot.callbackQuery('rules:pdf', async (ctx) => {
    await ctx.answerCallbackQuery().catch(() => {});
    const user = await getUser(ctx);
    try { await sendRulesPdf(ctx, user, true); }
    catch (e) { console.error('rules PDF resend failed', e?.description || e?.message || e); }
    return hasCurrentConsent(user) ? showRules(ctx, user, false) : showRules(ctx, user, true);
  });

  bot.callbackQuery('rules:withdraw', async (ctx) => {
    await ctx.answerCallbackQuery().catch(() => {});
    const user = await getUser(ctx);
    if (!hasCurrentConsent(user)) return showRules(ctx, user, true);
    return beginConsentWithdrawal(ctx, user);
  });

  bot.callbackQuery('withdraw:begin', async (ctx) => {
    await ctx.answerCallbackQuery().catch(() => {});
    const user = await getUser(ctx);
    if (!hasCurrentConsent(user)) return show(ctx, t(user.lang || 'en', 'consent_withdrawn_blocked'));
    await db.setState(env.DB, 0, `consent_withdrawal_${user.user_id}`, JSON.stringify({
      phrase: WITHDRAWAL_PHRASES[user.lang] || WITHDRAWAL_PHRASES.en,
      started_at: seats.nowSec(),
    }));
    return show(ctx, t(user.lang || 'en', 'withdraw_type_prompt'),
      new InlineKeyboard().text(t(user.lang, 'b_cancel'), 'withdraw:cancel'), { parse_mode: 'HTML' });
  });

  bot.callbackQuery('withdraw:cancel', async (ctx) => {
    await ctx.answerCallbackQuery().catch(() => {});
    const user = await getUser(ctx);
    await db.delState(env.DB, 0, `consent_withdrawal_${user.user_id}`);
    return show(ctx, t(user.lang || 'en', 'withdraw_cancelled'),
      new InlineKeyboard().text(t(user.lang || 'en', 'b_back'), 'rules'));
  });

  bot.callbackQuery('channel:confirm', async (ctx) => {
    await ctx.answerCallbackQuery().catch(() => {});
    const currentPanelId = Number(ctx.callbackQuery?.message?.message_id || 0);
    if (currentPanelId) await ctx.api.deleteMessage(ctx.chat.id, currentPanelId).catch(() => {});
    await db.delState(env.DB, ctx.chat.id, 'last_screen');
    const user = await getUser(ctx);
    if (!user.lang) return showLang(ctx);
    if (!hasCurrentConsent(user)) return showRules(ctx, user, true);
    if (user.lang === 'de' && !['fa', 'en'].includes(user.translation_lang)) return showTranslationLanguage(ctx, user, 'onboarding');
    const inChannel = await checkChannelMembership(ctx, user.user_id);
    if (!inChannel) {
      return show(ctx, t(user.lang, 'channel_not_joined'), new InlineKeyboard()
        .url(t(user.lang, 'b_join_channel'), `https://t.me/${String(env.ANNOUNCE_CHANNEL_USERNAME || seats.ANNOUNCE_CHANNEL).replace('@', '')}`)
        .row()
        .text(t(user.lang, 'b_confirm_channel'), 'channel:confirm'));
    }
    if (await db.getState(env.DB, 0, `pending_report_quiz_${user.user_id}`)) return openPendingQuiz(ctx, user);
    return showMenu(ctx, user);
  });

  bot.callbackQuery('langmenu', guarded(async (ctx, user, lang) => {
    await db.setState(env.DB, 0, `lang_return_${user.user_id}`, 'settings');
    return showLang(ctx, true, lang, 'settings');
  }));

  bot.callbackQuery('translationlangmenu', guarded(async (ctx, user, lang) => {
    if (lang !== 'de') return showSettings(ctx, user);
    return showTranslationLanguage(ctx, user, 'settings');
  }));

  bot.callbackQuery('menu', guarded((ctx, user) => showMenu(ctx, user)));
  bot.callbackQuery('settings', guarded(async (ctx, user) => {
    await db.delState(env.DB, 0, `lang_return_${user.user_id}`);
    return showSettings(ctx, user);
  }));
  bot.callbackQuery('rules', guarded((ctx, user) => showRules(ctx, user, false)));
  bot.callbackQuery('faq', guarded(async (ctx, user, lang) => showFaqMenu(ctx, user, lang)));
  bot.callbackQuery(/^faqq:(\d{1,2})$/, guarded(async (ctx, user, lang) => {
    const index = Number(ctx.match[1]);
    const question = (BEGINNER_FAQ[lang] || BEGINNER_FAQ.en)[index];
    if (!question) return showFaqMenu(ctx, user, lang);
    return answerSupportQuestion(ctx, user, question, 'faq');
  }));
  bot.callbackQuery('faq:ask', guarded(async (ctx, user, lang) => openAiSupport(ctx, user, lang)));
  bot.callbackQuery('help', guarded(async (ctx, user, lang) => {
    await db.delState(env.DB, 0, `ai_support_${user.user_id}`);
    return showHelpMenu(ctx, lang);
  }));
  bot.callbackQuery('help:guide', guarded((ctx, user, lang) =>
    show(ctx, helpText(lang, isAdmin(ctx.from.id)), new InlineKeyboard().text(t(lang, 'b_back'), 'help'))));

  bot.callbackQuery('ai_support', guarded(async (ctx, user, lang) => openAiSupport(ctx, user, lang)));

  bot.callbackQuery('ai_support:clear', guarded(async (ctx, user, lang) => {
    await db.clearGroqChatHistory(env.DB, user.user_id);
    return show(ctx, t(lang, 'ai_chat_cleared'), new InlineKeyboard()
      .text(t(lang, 'b_ai_support'), 'ai_support')
      .row()
      .text(t(lang, 'b_back'), 'help'));
  }));

  // ---------- level choice ----------
  bot.callbackQuery('lvl', guarded(async (ctx, user, lang) => {
    const cd = await seats.cooldownDays(env, user.user_id);
    if (cd) return show(ctx, t(lang, 'cooldown', { days: cd }), backKb(lang));
    return show(ctx, t(lang, 'pick_level'), levelKb('lvl', lang));
  }));

  bot.callbackQuery(/^lvl:(A2|B1|B2C1)$/, guarded(async (ctx, user, lang) => {
    if (user.level) return showMenu(ctx, user);   // already has a level -> must use "change"
    const cd = await seats.cooldownDays(env, user.user_id);
    if (cd) return show(ctx, t(lang, 'cooldown', { days: cd }), backKb(lang));
    const level = ctx.match[1];
    await db.updateUser(env.DB, user.user_id, { level });
    const res = await seats.requestSeat(bot, env, user.user_id, level);
    return reportSeatResult(ctx, lang, res);
  }));

  // ---------- level change (once a week) ----------
  async function openChangeLevel(ctx, user, lang, backTo, prefix) {
    if (!user.level) return show(ctx, t(lang, 'change_no_level'), backKb(lang, backTo));
    const wait = user.last_level_change + seats.WEEK - seats.nowSec();
    if (wait > 0) {
      return show(ctx, t(lang, 'change_wait', { days: Math.ceil(wait / 86400) }), backKb(lang, backTo));
    }
    return show(ctx, t(lang, 'pick_new_level'), levelKb(prefix, lang, backTo));
  }

  bot.callbackQuery('chg', guarded((ctx, user, lang) =>
    openChangeLevel(ctx, user, lang, 'menu', 'chg')));
  bot.callbackQuery('chg_settings', guarded((ctx, user, lang) =>
    openChangeLevel(ctx, user, lang, 'settings', 'chgset')));

  bot.callbackQuery(/^chg(set)?:((?:A2)|(?:B1)|(?:B2C1))$/, guarded(async (ctx, user, lang) => {
    const backTo = ctx.match[1] === 'set' ? 'settings' : 'menu';
    const level = ctx.match[2];
    if (!user.level) return show(ctx, t(lang, 'change_no_level'), backKb(lang, backTo));
    const wait = user.last_level_change + seats.WEEK - seats.nowSec();
    if (wait > 0) return show(ctx, t(lang, 'change_wait', { days: Math.ceil(wait / 86400) }), backKb(lang, backTo));
    if (level === user.level) return show(ctx, t(lang, 'change_same'), backKb(lang, backTo));

    await seats.cancelUserSeat(bot, env, user.user_id);
    await db.updateUser(env.DB, user.user_id, { level, last_level_change: seats.nowSec() });
    seats.fillSeats(bot, env, user.level).catch((e) => console.error(e));   // old seat → next in queue
    const res = await seats.requestSeat(bot, env, user.user_id, level);
    if (res.status === 'invited' || res.status === 'queued') {
      await ctx.reply(t(lang, 'level_changed', { level: levelLabel(level) })).catch(() => {});
    }
    return reportSeatResult(ctx, lang, res);
  }));

  // ---------- queue / invite status, leave ----------
  bot.callbackQuery('qpos', guarded(async (ctx, user, lang) => {
    const q = await db.getQueueRow(env.DB, user.user_id);
    if (q) {
      const pos = await db.queuePosition(env.DB, user.user_id);
      return show(ctx, t(lang, 'already_queued', { level: levelLabel(q.level), pos }), queueKb(lang));
    }
    const invs = await db.getActiveInvitesForUser(env.DB, user.user_id);
    if (invs.length) {
      const kb = new InlineKeyboard()
        .text(t(lang, 'b_resend'), 'inv:again').text(t(lang, 'b_cancel_invite'), 'inv:cancel').row()
        .text(t(lang, 'b_back'), 'menu');
      return show(ctx, t(lang, 'invite_active', { level: levelLabel(invs[0].level) }), kb);
    }
    return show(ctx, t(lang, 'queue_none'), backKb(lang));
  }));

  bot.callbackQuery('qleave', guarded(async (ctx, user, lang) => {
    const q = await db.getQueueRow(env.DB, user.user_id);
    if (!q) return show(ctx, t(lang, 'queue_none'), backKb(lang));
    await seats.releaseWaiting(bot, env, user.user_id);
    return showMenu(ctx, { ...user, level: null }, t(lang, 'left_queue'));
  }));

  bot.callbackQuery('inv:again', guarded(async (ctx, user, lang) => {
    const invs = await db.getActiveInvitesForUser(env.DB, user.user_id);
    if (!invs.length) return show(ctx, t(lang, 'queue_none'), backKb(lang));
    await seats.sendInvite(bot, env, user.user_id, invs[0].level, invs[0].link);
    return show(ctx, t(lang, 'invite_sent'), backKb(lang));
  }));

  bot.callbackQuery('inv:cancel', guarded(async (ctx, user, lang) => {
    await seats.releaseWaiting(bot, env, user.user_id);
    return showMenu(ctx, { ...user, level: null }, t(lang, 'invite_cancelled'));
  }));

  // ---------- streak / leaderboard / reminders ----------
  async function groupStats(userId) {
    const groups = await db.getUserGroups(env.DB, userId);
    if (!groups.length) return null;
    const g = groups[0];
    const today = logic.todayTehran();
    const since = DateTime.fromISO(today).minus({ days: 120 }).toISODate();
    const reports = await db.getReportsSince(env.DB, g.chat_id, since);
    const excuses = await db.getExcusesSince(env.DB, g.chat_id, since);
    return { g, today, reports, excuses };
  }

  bot.callbackQuery('streak', guarded(async (ctx, user, lang) => {
    const s = await groupStats(user.user_id);
    if (!s) return show(ctx, t(lang, 'not_in_group'), backKb(lang));
    const r = logic.streakFor(user.user_id, s.reports, s.excuses, s.today);
    return show(ctx, t(lang, 'streak', { n: r.streak, w: r.week }), backKb(lang));
  }));

  bot.callbackQuery('lb', guarded(async (ctx, user, lang) => {
    const s = await groupStats(user.user_id);
    if (!s) return show(ctx, t(lang, 'not_in_group'), backKb(lang));
    const members = await db.getActiveMembers(env.DB, s.g.chat_id);
    const rows = logic.buildLeaderboard(members, s.reports, s.excuses, s.today).slice(0, 10);
    const medals = ['🥇', '🥈', '🥉'];
    const lines = rows.map((r, i) =>
      `${medals[i] || `${i + 1}.`} ${r.username || r.user_id} — 🔥${r.streak} · ${r.week}/7`);
    return show(ctx, `${t(lang, 'lb_title')} (${levelLabel(s.g.level)})\n${t(lang, 'lb_hint')}\n\n${lines.join('\n')}`, backKb(lang));
  }));

  bot.callbackQuery('rem', guarded(async (ctx, user, lang) => {
    const reminders = user.reminders ? 0 : 1;
    await db.updateUser(env.DB, user.user_id, { reminders });
    return showSettings(ctx, { ...user, reminders }, t(lang, reminders ? 'rem_on' : 'rem_off'));
  }));

  // ---------- contact admin (support inbox) ----------
  async function askSupport(ctx, user, lang) {
    await Promise.all(['report_mode_', 'ai_support_', 'report_words_'].map(prefix => db.delState(env.DB, 0, prefix + user.user_id)));
    await db.setState(env.DB, 0, `support_${user.user_id}`, String(seats.nowSec()));
    const kb = new InlineKeyboard().text(t(lang, 'b_cancel'), 'sup:cancel');
    return show(ctx, t(lang, 'sup_ask'), kb);
  }

  bot.chatType('private').command('support', async (ctx) => {
    const user = await gate(ctx);
    if (user) return askSupport(ctx, user, user.lang);
  });
  bot.callbackQuery('sup', guarded(askSupport));
  bot.callbackQuery('sup:cancel', guarded(async (ctx, user, lang) => {
    await db.delState(env.DB, 0, `support_${user.user_id}`);
    return showMenu(ctx, user, t(lang, 'cancelled'));
  }));

  // Delegate report workflow buttons to learning module
  bot.callbackQuery('r:start', guarded(async (ctx, user, lang) => {
    return learning.start(ctx, user, lang);
  }));
  bot.callbackQuery('r:theme', guarded(async (ctx, user, lang) => {
    return learning.showTheme(ctx, user, lang);
  }));

  async function deliverSupport(ctx, user, lang, text) {
    await db.delState(env.DB, 0, `support_${user.user_id}`);
    const recent = await db.countRecentSupport(env.DB, user.user_id, seats.nowSec() - 3600);
    if (recent >= 5) return show(ctx, t(lang, 'sup_limit'), backKb(lang));

    const body = text.slice(0, 3500);
    const id = await db.addSupportMessage(env.DB, user, body, seats.nowSec());

    const who = user.first_name || user.username || `User ${user.user_id}`;
    const whoHtml = `<a href="tg://user?id=${Number(user.user_id)}">${escHtml(who)}</a> (ID <code>${Number(user.user_id)}</code>)`;
    const kb = new InlineKeyboard().text('💬 Reply', `a:rp:${id}`).text('✅ Done', `a:dn:${id}`);
    let delivered = 0;
    for (const adminId of seats.adminIds(env)) {
      try {
        await bot.api.sendMessage(adminId,
          `📩 New message #${id}\nFrom: ${whoHtml} · ${escHtml(lang)}\n\n${escHtml(body)}`, { reply_markup: kb, parse_mode: 'HTML' });
        delivered++;
      } catch (e) { console.error('support notify failed for', adminId, e?.description || e); }
    }
    if (!delivered) console.error('support: no admin could be notified – check ADMIN_ID and that the admin pressed Start');

    return show(ctx, t(lang, 'sup_sent'), backKb(lang));
  }

  // ---------- admin: backup ----------
  async function doBackup(ctx) {
    const previous = await db.getState(env.DB, ctx.chat.id, 'last_backup_messages');
    let previousIds = [];
    try { previousIds = JSON.parse(previous || '[]').map(Number).filter(Number.isSafeInteger); } catch {}

    const { sql, counts, total, stamp } = await buildBackupSql(env.DB);
    const caption = `💾 Backup ${stamp.slice(0, 10)} · ${total} rows\nRestore: npx wrangler d1 execute reportbot --remote --file=<this file>`;
    const document = await ctx.replyWithDocument(backupFile(sql, stamp), { caption });
    const detail = Object.entries(counts).filter(([, n]) => n).map(([k, n]) => `${k}: ${n}`).join(' · ');
    const confirmation = await ctx.reply(`✅ Backup created: ${total} rows.\n${detail || 'database is empty'}`);
    await db.setState(env.DB, ctx.chat.id, 'last_backup_messages',
      JSON.stringify([document.message_id, confirmation.message_id]));
    if (helpers.scheduleDelete) {
      await helpers.scheduleDelete(ctx.chat.id, confirmation.message_id, 30, 'timer');
    }
    // Only delete the previous backup after the new file and its metadata were sent.
    if (previousIds.length) {
      await Promise.all(previousIds.map(id => ctx.api.deleteMessage(ctx.chat.id, id).catch(() => {})));
    }
  }

  bot.chatType('private').command('backup', async (ctx) => {
    if (!isAdmin(ctx.from.id)) return denyAdmin(ctx);
    return doBackup(ctx);
  });

  bot.chatType('private').command('panel', async (ctx) => {
    if (!isAdmin(ctx.from.id)) return denyAdmin(ctx);
    return showAdminMenu(ctx);
  });

  const parseAdminTarget = (ctx) => {
    const replyId = Number(ctx.message?.reply_to_message?.from?.id || 0);
    const arg = Number(String(ctx.match || '').trim().split(/\s+/)[0] || 0);
    return Number.isSafeInteger(replyId) && replyId > 0 ? replyId : (Number.isSafeInteger(arg) && arg > 0 ? arg : 0);
  };

  bot.chatType('private').command('ban', async (ctx) => {
    if (!isAdmin(ctx.from.id)) return denyAdmin(ctx);
    const targetId = parseAdminTarget(ctx);
    if (!targetId || targetId === ctx.from.id) return ctx.reply('Usage: /ban <telegram_user_id> (or reply to a member message).');
    await db.setBotAccessBan(env.DB, targetId, ctx.from.id, 'global_access_ban');
    await db.logAnalyticsEvent(env.DB, 'admin_global_ban', { userId: targetId, properties: { admin_id: ctx.from.id } }).catch(() => {});
    await removeUserFromAllGroups(targetId, 'global_access_ban', ctx.from.id);
    try { await bot.api.sendMessage(targetId, t((await db.getUser(env.DB, targetId))?.lang || 'en', 'bot_access_banned')); } catch {}
    return ctx.reply(`🚫 User ${targetId} is now banned from the bot and removed from their learning groups. Use /unban ${targetId} to restore bot access.`);
  });

  bot.chatType('private').command('unban', async (ctx) => {
    if (!isAdmin(ctx.from.id)) return denyAdmin(ctx);
    const targetId = parseAdminTarget(ctx);
    if (!targetId) return ctx.reply('Usage: /unban <telegram_user_id>.');
    const active = await db.getBotAccessBan(env.DB, targetId);
    if (active?.reason === 'consent_withdrawal') {
      return ctx.reply(`User ${targetId} withdrew consent. Use /restore ${targetId} only if an administrator explicitly approves reinstatement.`);
    }
    await db.clearBotAccessBan(env.DB, targetId, ctx.from.id);
    for (const ban of await db.getActiveGroupBansForUser(env.DB, targetId, 'global_access_ban')) {
      await db.unbanGroupMember(env.DB, ban.chat_id, targetId, ctx.from.id);
      await bot.api.unbanChatMember(ban.chat_id, targetId, { only_if_banned: true }).catch(() => {});
    }
    await db.logAnalyticsEvent(env.DB, 'admin_global_unban', { userId: targetId, properties: { admin_id: ctx.from.id } }).catch(() => {});
    return ctx.reply(`✅ Bot access restored for ${targetId}. They must send /start and complete any required onboarding.`);
  });

  bot.chatType('private').command('restore', async (ctx) => {
    if (!isAdmin(ctx.from.id)) return denyAdmin(ctx);
    const targetId = parseAdminTarget(ctx);
    if (!targetId) return ctx.reply('Usage: /restore <telegram_user_id>.');
    await db.clearBotAccessBan(env.DB, targetId, ctx.from.id);
    await db.updateUser(env.DB, targetId, { consent_withdrawn_at: null, rules_ok: 0, consent_version: null });
    for (const reason of ['consent_withdrawal', 'global_access_ban']) {
      for (const ban of await db.getActiveGroupBansForUser(env.DB, targetId, reason)) {
        await db.unbanGroupMember(env.DB, ban.chat_id, targetId, ctx.from.id);
        await bot.api.unbanChatMember(ban.chat_id, targetId, { only_if_banned: true }).catch(() => {});
      }
    }
    return ctx.reply(`✅ User ${targetId} has been reinstated by admin. They must send /start and accept the current rules again.`);
  });

  // ---------- private text: admin reply / broadcast text / support message / learning drafts ----------
  bot.chatType('private').command('aitest', async ctx => {
    if (!isAdmin(ctx.from.id)) return denyAdmin(ctx);
    const loading = await ctx.reply('Testing configured AI providers…');
    const result = await ai.checkProviders(env);
    await ctx.api.deleteMessage(ctx.chat.id, loading.message_id).catch(() => {});
    return show(ctx, 'AI connection test\n\n' + result.join('\n'), aBack());
  });

  bot.chatType('private').on('message:text', async (ctx, next) => {
    const text = ctx.message.text;
    if (text.startsWith('/')) return next();   // let command handlers (registered later) run

    const withdrawalState = await db.getState(env.DB, 0, `consent_withdrawal_${ctx.from.id}`);
    if (withdrawalState) {
      let expected = '';
      let startedAt = 0;
      try { const parsed = JSON.parse(withdrawalState); expected = String(parsed.phrase || ''); startedAt = Number(parsed.started_at || 0); } catch {}
      const user = await getUser(ctx);
      if (!expected || seats.nowSec() - startedAt > 15 * 60) {
        await db.delState(env.DB, 0, `consent_withdrawal_${ctx.from.id}`);
        return ctx.reply(t(user.lang || 'en', 'withdraw_cancelled'));
      }
      if (text.normalize('NFKC').trim() !== expected.normalize('NFKC').trim()) {
        return ctx.reply(t(user.lang || 'en', 'withdraw_type_prompt'), { parse_mode: 'HTML' });
      }
      return completeConsentWithdrawal(ctx, user);
    }

    if (isAdmin(ctx.from.id)) {
      const dictionaryEditRaw = await db.getState(env.DB, 0, `dict_edit_${ctx.from.id}`);
      if (dictionaryEditRaw) {
        let editState = null;
        try { editState = JSON.parse(dictionaryEditRaw); } catch {}
        if (!editState || seats.nowSec() - Number(editState.started_at || 0) > 15 * 60) {
          await db.delState(env.DB, 0, `dict_edit_${ctx.from.id}`);
          if (editState?.prompt_message_id) await bot.api.deleteMessage(ctx.chat.id, Number(editState.prompt_message_id)).catch(() => {});
          await ctx.deleteMessage().catch(() => {});
          return ctx.reply('⏳ Dictionary edit expired. Open the suggestion again to edit it.');
        }
        if (!text.trim() || text.trim().length > 120) {
          return ctx.reply('Please send one German word or short phrase (maximum 120 characters).');
        }
        try {
          const translation = await ai.translateWord(env, text.trim());
          await db.addAiSupportLog(env.DB, {
            user_id: ctx.from.id, username: ctx.from.username || null,
            first_name: ctx.from.first_name || null, lang: 'en',
            question: `Admin dictionary edit: ${text.trim()}`,
            answer: `German headword: ${translation.word || text.trim()}\nPersian: ${translation.fa}\nEnglish: ${translation.en}`,
            provider: 'AI dictionary translation', feature: 'dictionary_edit', created_at: seats.nowSec(),
          }).catch(e => console.error('dictionary edit audit log failed', e?.message || e));
          const updated = await db.updateDictionarySuggestion(env.DB, Number(editState.suggestion_id), translation);
          if (!updated) {
            await db.delState(env.DB, 0, `dict_edit_${ctx.from.id}`);
            await ctx.deleteMessage().catch(() => {});
            return ctx.reply('This suggestion is no longer pending and cannot be edited.');
          }
          const suggestion = await db.getDictionarySuggestion(env.DB, Number(editState.suggestion_id));
          await bot.api.editMessageText(Number(editState.chat_id), Number(editState.message_id),
            await dictionarySuggestionAdminText(suggestion), {
              parse_mode: 'HTML', reply_markup: dictionarySuggestionKeyboard(suggestion.id),
              disable_web_page_preview: true,
            });
          await db.delState(env.DB, 0, `dict_edit_${ctx.from.id}`);
          if (editState.prompt_message_id) await bot.api.deleteMessage(ctx.chat.id, Number(editState.prompt_message_id)).catch(() => {});
          await ctx.deleteMessage().catch(() => {});
          return ctx.reply('✅ Dictionary suggestion updated. It is still pending approval.');
        } catch (e) {
          console.error('dictionary suggestion edit failed', e?.description || e?.message || e);
          return ctx.reply('❌ Could not translate that word. Please try another spelling or press Cancel.');
        }
      }

      // 1) reply to a support message
      const st = await db.getState(env.DB, 0, `reply_${ctx.from.id}`);
      if (st) {
        const [msgId, ts] = st.split(':').map(Number);
        await db.delState(env.DB, 0, `reply_${ctx.from.id}`);
        if (seats.nowSec() - ts < REPLY_WINDOW) {
          const msg = await db.getSupportMessage(env.DB, msgId);
          if (!msg) return ctx.reply('❌ Message not found.');
          const lang = await db.getLang(env.DB, msg.user_id);
          const kb = new InlineKeyboard().text(t(lang, 'b_reply'), 'sup');
          try {
            await bot.api.sendMessage(msg.user_id, t(lang, 'sup_reply', { text: text.slice(0, 3500) }), { reply_markup: kb });
            await db.setSupportStatus(env.DB, msgId, 'answered');
            await ctx.deleteMessage().catch(() => {});
            return show(ctx, `✅ Reply sent to ${msg.first_name || msg.user_id}.`,
              new InlineKeyboard().text('📥 Inbox', 'a:inb'));
          } catch {
            await ctx.deleteMessage().catch(() => {});
            return sendForNextAction(ctx, '❌ Could not deliver (the user blocked the bot).');
          }
        }
      }

      // 2) Announcement draft editing (manual text is converted to Telegram HTML).
      const annEdit = await db.getState(env.DB, 0, `ann_edit_${ctx.from.id}`);
      if (annEdit) {
        await db.delState(env.DB, 0, `ann_edit_${ctx.from.id}`);
        const [draftId, startedAt] = annEdit.split(':').map(Number);
        if (seats.nowSec() - startedAt < BCAST_WINDOW) {
          const formatted = ai.toTelegramHtml(text.slice(0, 3500));
          if (!formatted.trim()) return sendForNextAction(ctx, '❌ The draft cannot be empty.');
          const updated = await db.updateAnnouncementDraft(env.DB, draftId, formatted, 'manual edit');
          if (!updated) return sendForNextAction(ctx, '❌ Announcement draft not found.');
          await ctx.deleteMessage().catch(() => {});
          return show(ctx, '✅ Draft saved. Open it again to review the saved version.',
            new InlineKeyboard().text('👁 Open updated draft', `a:annopen:${draftId}`)
              .text('📝 Drafts', 'a:anndrafts'));
        }
      }

      // 3) Create a brand-new channel announcement from text written by the admin.
      const annNew = await db.getState(env.DB, 0, `ann_new_${ctx.from.id}`);
      if (annNew) {
        await db.delState(env.DB, 0, `ann_new_${ctx.from.id}`);
        const startedAt = Number(annNew) || 0;
        if (seats.nowSec() - startedAt >= BCAST_WINDOW) {
          await ctx.deleteMessage().catch(() => {});
          return sendForNextAction(ctx, '⌛ Announcement composition expired. Open Announcements and choose “Write a new announcement” again.');
        }
        const raw = String(text || '').slice(0, 3500).trim();
        const formatted = ai.toTelegramHtml(raw);
        if (!formatted) {
          await ctx.deleteMessage().catch(() => {});
          return sendForNextAction(ctx, '❌ The announcement cannot be empty.');
        }
        const firstLine = raw.split(/\r?\n/).find(line => line.trim()) || 'Custom announcement';
        const titleText = firstLine.replace(/<[^>]*>/g, '').replace(/[*_`]/g, '')
          .replace(/&(?:amp|lt|gt|quot);/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 44) || 'Custom announcement';
        const stamp = Date.now();
        const draft = await db.createAnnouncementDraft(env.DB, {
          slug: `manual-${ctx.from.id}-${stamp}-${ctx.message.message_id}`,
          title: `✍️ ${titleText}`,
          text: formatted,
          provider: 'manual',
          created_at: stamp,
          updated_at: stamp,
        });
        await ctx.deleteMessage().catch(() => {});
        if (!draft) return showAnnouncementList(ctx, '❌ Could not save the new announcement. Please try again.');
        return showAnnouncementDraft(ctx, draft, '✅ Your announcement is saved as a draft. Review it before publishing.');
      }

      // 5) Broadcast to one or more selected groups. Bot API sends bypass the
      // incoming Persian/Arabic message filter by design.
      const groupInput = await db.getState(env.DB, 0, `group_bcast_input_${ctx.from.id}`);
      if (groupInput) {
        await db.delState(env.DB, 0, `group_bcast_input_${ctx.from.id}`);
        let input = null;
        try { input = JSON.parse(groupInput); } catch {}
        if (input && seats.nowSec() - Number(input.created_at) < BCAST_WINDOW) {
          const chatIds = [...new Set((input.chat_ids || []).map(Number).filter(Number.isSafeInteger))];
          if (!chatIds.length) return ctx.reply('❌ No groups selected.');
          const body = text.slice(0, 3500);
          await db.setState(env.DB, 0, `group_bcast_draft_${ctx.from.id}`, JSON.stringify({ text: body, chat_ids: chatIds }));
          const allGroups = await db.getAllLevelGroups(env.DB);
          const names = allGroups.filter(g => chatIds.includes(Number(g.chat_id))).map(g => g.title || g.chat_id);
          const kb = new InlineKeyboard()
            .text(`✅ Send to ${chatIds.length} groups`, 'a:bcgpost')
            .text('✖️ Cancel', 'a:bcgcancel');
          await ctx.deleteMessage().catch(() => {});
          return show(ctx, `📢 Group broadcast preview\n\nGroups:\n${names.map(n => `• ${n}`).join('\n')}\n\nMessage:\n\n${body}\n\nSend this message to the selected groups?`, kb);
        }
      }

      // 4) Broadcast text to all private users (admins are excluded).
      const bc = await db.getState(env.DB, 0, `bcast_${ctx.from.id}`);
      if (bc) {
        await db.delState(env.DB, 0, `bcast_${ctx.from.id}`);
        if (seats.nowSec() - Number(bc) < BCAST_WINDOW) {
          const body = text.slice(0, 3500);
          await db.setState(env.DB, 0, `bcdraft_${ctx.from.id}`, body);
          const n = await db.countUsers(env.DB, seats.adminIds(env));
          const kb = new InlineKeyboard()
            .text(`✅ Send to ${n} users`, 'a:bcy').text('✖️ Cancel', 'a:bcx');
          await ctx.deleteMessage().catch(() => {});
          return show(ctx, `📢 Preview:\n\n${body}\n\nSend this to ${n} private users? Admin accounts will not receive it.`, kb);
        }
      }

      // 4) FAQ add/edit
      const faqAdd = await db.getState(env.DB, 0, `faq_add_${ctx.from.id}`);
      if (faqAdd) {
        await db.delState(env.DB, 0, `faq_add_${ctx.from.id}`);
        if (faqAdd === 'question') {
          await db.setState(env.DB, 0, `faq_add_${ctx.from.id}`, `answer:${text.slice(0, 500)}`);
          await ctx.deleteMessage().catch(() => {});
          return show(ctx, '📝 Now enter the answer:', new InlineKeyboard().text('✖️ Cancel', 'a:faq'));
        } else if (faqAdd.startsWith('answer:')) {
          const question = faqAdd.slice(7);
          await db.addFAQEntry(env.DB, question, text.slice(0, 1000), 'fa');
          await ctx.deleteMessage().catch(() => {});
          return show(ctx, '✅ FAQ entry added!', new InlineKeyboard().text('📋 FAQ Management', 'a:faq'));
        }
      }

      const faqEditQ = await db.getState(env.DB, 0, `faq_editq_${ctx.from.id}`);
      if (faqEditQ) {
        await db.delState(env.DB, 0, `faq_editq_${ctx.from.id}`);
        const index = Number(faqEditQ);
        await db.updateFAQEntry(env.DB, index, text.slice(0, 500), '', 'fa');
        await ctx.deleteMessage().catch(() => {});
        return show(ctx, '✅ Question updated!', new InlineKeyboard().text('📋 FAQ Management', 'a:faq'));
      }

      const faqEditA = await db.getState(env.DB, 0, `faq_edita_${ctx.from.id}`);
      if (faqEditA) {
        await db.delState(env.DB, 0, `faq_edita_${ctx.from.id}`);
        const index = Number(faqEditA);
        const faq = await db.getFAQ(env.DB);
        const entry = faq[index];
        await db.updateFAQEntry(env.DB, index, entry.question, text.slice(0, 1000), entry.lang);
        await ctx.deleteMessage().catch(() => {});
        return show(ctx, '✅ Answer updated!', new InlineKeyboard().text('📋 FAQ Management', 'a:faq'));
      }

      // 5) Group message from admin
      const grpMsg = await db.getState(env.DB, 0, `grpm_${ctx.from.id}`);
      if (grpMsg) {
        await db.delState(env.DB, 0, `grpm_${ctx.from.id}`);
        if (seats.nowSec() - Number(grpMsg) < BCAST_WINDOW) {
          const chatId = Number(grpMsg);
          try {
            await bot.api.sendMessage(chatId, text.slice(0, 3500));
            await ctx.deleteMessage().catch(() => {});
            return sendTemporary(ctx, '✅ Message sent to group!', {}, 30);
          } catch (e) {
            await ctx.deleteMessage().catch(() => {});
            return sendForNextAction(ctx, `❌ Failed to send: ${e.message}`);
          }
        }
      }

      // 6) Legacy rules-editor state: the user-facing policy is now a versioned bilingual PDF.
      const rulesEdit = await db.getState(env.DB, 0, `rules_edit_${ctx.from.id}`);
      if (rulesEdit) {
        await db.delState(env.DB, 0, `rules_edit_${ctx.from.id}`);
        await ctx.deleteMessage().catch(() => {});
        return show(ctx, `Rules are maintained in the versioned bilingual PDF (${RULES_VERSION}). Update assets/rules-bilingual.html and regenerate src/rules-pdf.js, then deploy a new rules version.`,
          new InlineKeyboard().text('📜 Rules & Consent PDF', 'a:rules'));
      }
    }

    // 7) Texts & Settings editor
    const textsEdit = await db.getState(env.DB, 0, `texts_edit_${ctx.from.id}`);
    if (textsEdit) {
      await db.delState(env.DB, 0, `texts_edit_${ctx.from.id}`);
      try {
        const key = textsEdit;
        let value;
        if (key === 'custom_ai_prompt' || key === 'custom_channel_msgs') {
          value = JSON.parse(text);
        } else {
          value = text.slice(0, 10000);
        }
        await db.setState(env.DB, 0, key, JSON.stringify(value));
        await ctx.deleteMessage().catch(() => {});
        return show(ctx, '✅ Saved!', new InlineKeyboard().text('⚙️ Texts & Settings', 'a:texts'));
      } catch (e) {
        return ctx.reply(`❌ Invalid format: ${e.message}. Please try again.`);
      }
    }

    const userRecord = isAdmin(ctx.from.id) ? await getUser(ctx) : await gate(ctx);
    if (!userRecord) return;
    const user = { ...userRecord, lang: userRecord.lang || 'en' };

    // Check for learning draft mode first
    if (await learning.handleText(ctx, user, user.lang, text)) {
      return; // handled by learning module
    }

    // AI Support questions and FAQ follow-ups use one response path so every
    // question/answer pair is recorded consistently in the persistent D1 audit log.
    const aiSupportState = await db.getState(env.DB, 0, `ai_support_${user.user_id}`);
    if (aiSupportState) return answerSupportQuestion(ctx, user, text, 'ai_support');

    const since = Number(await db.getState(env.DB, 0, `support_${user.user_id}`) || 0);
    if (since && seats.nowSec() - since < SUPPORT_WINDOW) {
      return deliverSupport(ctx, user, user.lang, text);
    }
    return showMenu(ctx, user);
  });

  // ======================= ADMIN PANEL (English) =======================
  async function showAdminMenu(ctx, note = '') {
    const open = await db.countOpenSupport(env.DB);
    const wordBatches = await db.countPendingReportWordBatches(env.DB);
    const kb = new InlineKeyboard()
      // Required primary actions: row 1.
      .text('📢 Broadcast', 'a:bc').text('📣 Announcements', 'a:ann').row()
      // Required review actions: row 2.
      .text(`📥 Inbox (${open})`, 'a:inb').text(`📥 Words suggested (${wordBatches})`, 'a:words').row()
      // Group overview, backup and all configuration live behind dedicated panels.
      .text('📊 Groups & Backup', 'a:overview').text('⚙️ Settings', 'a:settings').row()
      .text('⬅️ Back', 'menu');
    return show(ctx, withNote(note, '🛠 Admin panel'), kb);
  }

  async function showAdminOverview(ctx, note = '') {
    const summary = await seats.buildSummary(bot, env);
    const kb = new InlineKeyboard()
      .text('💾 Create backup', 'a:bk').row()
      .text('⬅️ Admin panel', 'a:menu');
    return show(ctx, withNote(note, `📊 Groups & Backup\n\n${summary}`), kb);
  }

  async function showAdminSettings(ctx, note = '') {
    const quizLimit = await db.getQuizDailyLimit(env.DB);
    const dictPending = await db.countPendingDictionary(env.DB);
    const kb = new InlineKeyboard()
      .text('📏 Character limit', 'a:lim').text('⚠️ Missed-day limit', 'a:miss').row()
      .text(`🎯 Quiz limit (${quizLimit})`, 'a:quiz').text('🔄 Refresh queues', 'a:ref').row()
      .text('🟡 Excuse member', 'a:exc').text('📤 Message a group', 'a:grpmsg').row()
      .text(`📚 Dictionary (${dictPending})`, 'a:dict').text('📖 Vocabulary', 'a:vocab').row()
      .text('❓ FAQ / AI Logs', 'a:faq').text('🧪 AI connection test', 'a:aitest').row()
      .text('📜 Rules & Consent PDF', 'a:rules').text('📝 Texts & Settings', 'a:texts').row()
      .text('⬅️ Admin panel', 'a:menu');
    return show(ctx, withNote(note, '⚙️ Admin Settings & Tools'), kb);
  }

  const aBack = () => new InlineKeyboard().text('⬅️ Settings', 'a:settings');
  const gTitle = (g) => `${levelLabel(g.level)} – ${g.title || g.chat_id}`;

  // Public channel posts are filtered again at preview/publish time so an old
  // or manually edited admin-only draft cannot leak internal operations.
  const publicAnnouncementBody = (text) => ai.toTelegramHtml(
    String(text || '').split(/\r?\n/)
      .filter(line => !line.trim() || !ai.isAdminOnlySupportQuestion(line))
      .join('\n')
      .trim()
  );

  const announcementBody = (draft) => String(draft?.slug || '').startsWith('manual-')
    ? ai.toTelegramHtml(draft.text)
    : publicAnnouncementBody(draft?.text);

  const ANNOUNCEMENT_SOURCES = [
    {
      slug: 'intro',
      title: '🎉 Intro Message',
      source: 'اولین پیام کانال است. کانال برای اطلاع‌رسانی آپدیت‌های ربات، نکات یادگیری آلمانی، تم‌ها و چالش‌های روزانه است. کاربران برای شروع ربات در گفت‌وگوی خصوصی /start را بزنند، زبان و سطح خود را انتخاب کنند و قوانین را بپذیرند. لحن دوستانه و خوشامدگویی.',
      fallback: '<b>سلام دوست من! 👋</b>\n\nبه کانال Strenger Lehrer خوش اومدی! اینجا قراره از تازه‌ترین قابلیت‌های ربات، نکته‌های یادگیری آلمانی و تم‌ها و چالش‌های روزانه باخبر بشی.\n\nبرای شروع، وارد گفت‌وگوی خصوصی ربات شو و دستور /start رو بزن؛ زبان و سطح خودت رو انتخاب کن تا همراه هم آلمانی رو تمرین کنیم.\n\nبا هم پیش می‌ریم! 💚\n<b>Strenger Lehrer</b>',
    },
    {
      slug: 'changelog-v1',
      title: '📋 Changelog v1.1–1.8',
      source: 'خلاصه تغییرات کاربران در نسخه‌های ۱.۱ تا ۱.۸: زمان‌بندی منظم گزارش روزانه و ثبت بهتر گزارش‌ها؛ گروه‌های سطح‌بندی‌شده با ظرفیت مشخص، صف انتظار و لینک دعوت شخصی؛ انتخاب و تغییر سطح با قوانین روشن؛ نمایش استریک، لیدربورد و یادآوری‌ها؛ پشتیبانی از گروه‌های خصوصی؛ بهبود سرعت و پایداری؛ مدیریت بهتر عضویت و لینک‌های دعوت؛ تشخیص گزارش‌های تکراری و بهبود وضعیت روزانه.',
      fallback: '<b>📋 مسیر پیشرفت Strenger Lehrer | نسخه‌های ۱.۱ تا ۱.۸</b>\n\n<b>v1.1</b> 📝 بهبود ثبت و زمان‌بندی گزارش‌های روزانه.\n\n<b>v1.2</b> 🚀 گروه‌های سطح‌بندی‌شده، صف انتظار، لینک دعوت شخصی، استریک، لیدربورد و یادآوری‌ها.\n\n<b>v1.3</b> ⚙️ مدیریت بهتر عضویت و پشتیبانی از گروه‌های خصوصی.\n\n<b>v1.4</b> 🔒 شفاف‌تر شدن روند تغییر سطح پس از وقفه در فعالیت.\n\n<b>v1.5</b> 🧩 بهبود سرعت و پایداری ربات.\n\n<b>v1.6</b> ✍️ بهبود تجربه گزارش‌نویسی و راهنمایی کاربران.\n\n<b>v1.7</b> 🔄 بهبود منوها، وضعیت و روند عضویت.\n\n<b>v1.8</b> 🛡 تشخیص بهتر گزارش‌های تکراری و بهبود مدیریت دعوت‌ها.',
    },
    {
      slug: 'v2-intro',
      title: '🚀 v2 & v2.1 Intro',
      source: 'ویژگی‌های قابل استفاده کاربران در نسخه ۲ و ۲.۱: نوشتن پیش‌نویس گزارش در چت خصوصی، دریافت نسخه اصلاح‌شده با حفظ منظور نویسنده، مشاهده ترجمه و توضیح خطاهای مهم، پیشنهاد واژگان کاربردی از گزارش، آزمون چهارگزینه‌ای واژگان، موضوع روزانه با امتیاز تشویقی، پرسش‌های متداول و پشتیبانی هوشمند. فقط مواردی را ذکر کن که کاربر عادی می‌تواند استفاده کند.',
      fallback: '<b>🚀 معرفی نسخه ۲ و ۲.۱ Strenger Lehrer</b>\n\nنوشتن گزارش روزانه هوشمندتر و کاربردی‌تر شده! ✨\n\n• پیش‌نویس گزارش رو در چت خصوصی می‌فرستی و نسخه اصلاح‌شده رو با حفظ منظور خودت دریافت می‌کنی.\n• ترجمه و توضیح اشتباهات مهم رو می‌بینی.\n• واژگان کاربردی از متن گزارش پیشنهاد می‌شن.\n• می‌تونی با آزمون‌های چهارگزینه‌ای واژگانت رو تمرین کنی.\n• موضوع روزانه و امتیاز تشویقی به تمرینت انگیزه می‌ده.\n• پرسش‌های متداول و پشتیبانی هوشمند هم در دسترسه.\n\nهدف اینه که تمرین آلمانی ساده‌تر و مؤثرتر بشه. 💚',
    },
    {
      slug: 'v2.1-ai-reporting',
      title: '🤖 v2.1 · گزارش‌نویسی هوشمند و واژگان',
      version: '2.1',
      templateOnly: true,
      source: 'اطلاعیه فارسی برای کاربران عادی درباره قابلیت‌های عمومی نسخه ۲.۱: قابلیت هوش مصنوعی اضافه شد و روش قبلی #bericht کنار گذاشته شد؛ کاربر گزارش را مستقیم در گفت‌وگوی خصوصی ربات می‌نویسد. گردش‌کار شامل پیش‌نویس، بازنویسی، پیش‌نمایش، اصلاح و تأیید پیش از ارسال به گروه است. توضیح خطاها و واژگان، آزمون چهارگزینه‌ای واژگان، تمرین با موضوع روز و ۱۰ امتیاز تشویقی برای گزارش مرتبط با موضوع روز، و امکان پیشنهاد واژه از متن گزارش را ذکر کن. فقط قابلیت‌های قابل استفاده کاربران را بنویس.',
      fallback: `<b>🤖 v2.1 | گزارش‌نویسی هوشمند و تمرین واژگان</b>

🔥 قابلیت هوش مصنوعی به ربات اضافه شد و روش قبلی <code>#bericht</code> کنار گذاشته شد. از این به بعد می‌توانید گزارش‌تان را مستقیم در گفت‌وگوی خصوصی ربات بنویسید.

• گزارش شما در چت خصوصی به‌صورت هوشمند تحلیل و بازنویسی می‌شود؛ پیش‌نویس را می‌بینید، در صورت نیاز اصلاح می‌کنید و بعد از تأیید، آن را برای گروه می‌فرستید.
• توضیح خطاهای مهم و واژگان کاربردی را دریافت می‌کنید.
• با آزمون‌های چهارگزینه‌ای، واژگان را تمرین می‌کنید.
• با نوشتن گزارشی مرتبط با موضوع روز، می‌توانید ۱۰ امتیاز تشویقی بگیرید.
• می‌توانید از متن گزارش‌تان واژه‌هایی برای افزودن به واژگان پیشنهاد کنید.

هدف این تغییرات، ساده‌تر شدن گزارش‌نویسی و مؤثرتر شدن تمرین آلمانی است. 💚`,
    },
    {
      slug: 'v2.1-help-updates',
      title: '🧭 v2.2 · راهنما و اطلاع‌رسانی به‌روزرسانی‌ها',
      version: '2.2',
      templateOnly: true,
      source: 'اطلاعیه فارسی برای کاربران عادی درباره تغییرات قابل مشاهده نسخه ۲.۱: انتقال پرسش‌های متداول FAQ و پشتیبانی هوشمند AI Support به بخش Help. پس از انتشار نسخه جدید ربات، کاربر پیام اطلاع‌رسانی متناسب با زبان انتخابی خود دریافت می‌کند و برای بارگذاری تغییرات در گفت‌وگوی خصوصی باید /start را بزند. موارد مدیریتی کانال، پیش‌نویس اطلاعیه‌ها و قابلیت‌های broadcast را ذکر نکن.',
      fallback: `<b>🧭 v2.2 | دسترسی آسان‌تر به راهنما و پشتیبانی</b>

• بخش پرسش‌های متداول (FAQ) و پشتیبانی هوشمند (AI Support) به قسمت <b>Help</b> منتقل شدند؛ برای راهنمایی و پرسیدن سؤال می‌توانید از همین بخش استفاده کنید.

• بعد از انتشار نسخه جدید ربات، پیام به‌روزرسانی به زبان انتخابی شما ارسال می‌شود. برای بارگذاری تغییرات در گفت‌وگوی خصوصی ربات، کافی است دستور /start را بزنید.

با این تغییرات، دسترسی به راهنما و قابلیت‌های جدید ساده‌تر شده است. 💚`,
    },
    {
      slug: 'v2.3',
      title: '✨ Changelog v2.3',
      source: 'تغییرات قابل مشاهده برای کاربران در نسخه ۲.۳: بهبود پایداری و کیفیت پاسخ‌گویی هوشمند؛ دسترسی ساده‌تر به پرسش‌های متداول و پشتیبانی هوشمند از بخش Help؛ حذف گزینه‌های غیرضروری از منوی اصلی؛ نمایش اطلاع‌رسانی نسخه جدید متناسب با زبان کاربر و راهنمایی برای ارسال /start جهت بارگذاری تغییرات.',
      fallback: '<b>✨ Strenger Lehrer | تغییرات نسخه ۲.۳</b>\n\nدر نسخه ۲.۳ تمرکز روی تجربه ساده‌تر و روان‌تر کاربران بوده: 💚\n\n<b>🤖 پشتیبانی هوشمند</b>\n• بهبود پایداری و کیفیت پاسخ‌گویی هوشمند.\n• دسترسی به پرسش‌های متداول و پشتیبانی هوشمند از بخش Help.\n\n<b>🧭 تجربه کاربری</b>\n• ساده‌تر شدن منوی اصلی و حذف گزینه‌های غیرضروری.\n• راهنمایی روشن‌تر برای استفاده از قابلیت‌های ربات.\n\n<b>🔄 به‌روزرسانی</b>\n• پس از انتشار نسخه جدید، پیام اطلاع‌رسانی متناسب با زبان شما نمایش داده می‌شود. برای بارگذاری تغییرات در گفت‌وگوی خصوصی، کافی است /start را بزنید.',
    },
  ];

  async function ensureAnnouncementDrafts() {
    await db.recoverStaleAnnouncementPosts(env.DB);
    // The admin confirmed that the second historical Persian notice is v2.2.
    // Relabel an existing seed once without changing its published channel post.
    const v22Relabelled = await db.getState(env.DB, 0, 'announcement_v22_help_label_migrated');
    if (!v22Relabelled) {
      const existing = (await db.listAnnouncementDrafts(env.DB, 10)).find(x => x.slug === 'v2.1-help-updates');
      if (!existing || existing.status !== 'posting') {
        if (existing) {
          const title = String(existing.title || '').replace(/^🧭 v2\.1/, '🧭 v2.2');
          const text = String(existing.text || '').replace(
            '<b>🧭 v2.1 | دسترسی آسان‌تر به راهنما و پشتیبانی</b>',
            '<b>🧭 v2.2 | دسترسی آسان‌تر به راهنما و پشتیبانی</b>'
          );
          if (title !== existing.title || text !== existing.text) {
            await db.relabelAnnouncementDraft(env.DB, existing.id, title, text);
          }
        }
        await db.setState(env.DB, 0, 'announcement_v22_help_label_migrated', '1');
      }
    }
    // The old one-click test announcements were deleted from the channel by
    // the admin; clear their cached FAQ context once so they are not shown as live updates.
    const migrated = await db.getState(env.DB, 0, 'announcement_manager_v23_initialized');
    if (!migrated) {
      await db.delState(env.DB, 0, 'channel_messages');
      await db.setState(env.DB, 0, 'announcement_manager_v23_initialized', '1');
    }
    // Seed historical announcement drafts once. The database itself retains only
    // the latest ten; do not recreate an older draft every time it falls out of that window.
    const historySeeded = await db.getState(env.DB, 0, 'announcement_history_v26_seeded');
    if (!historySeeded) {
      const current = await db.listAnnouncementDrafts(env.DB, 10);
      const known = new Set(current.map(x => x.slug));
      const missing = ANNOUNCEMENT_SOURCES.filter(x => !known.has(x.slug));
      if (missing.length) {
        const aiMissing = missing.filter(x => !x.templateOnly);
        let generated = null;
        if (aiMissing.length) {
          try {
            generated = await ai.generateAnnouncementDrafts(
              env,
              aiMissing.map(({ slug, title, source }) => ({ slug, title, source }))
            );
          } catch (e) {
            console.error('Announcement AI draft generation failed; using editable source templates:', e?.message || e);
          }
        }
        const generatedBySlug = new Map((generated?.drafts || []).map(x => [x.slug, x.text]));
        for (let i = 0; i < missing.length; i++) {
          const seed = missing[i];
          const generatedText = generatedBySlug.get(seed.slug);
          await db.createAnnouncementDraft(env.DB, {
            slug: seed.slug,
            title: seed.title,
            text: generatedText || ai.toTelegramHtml(seed.fallback),
            provider: generatedText ? generated.provider : 'template',
            created_at: Date.now() + i,
            updated_at: Date.now() + i,
          });
        }
      }
      await db.setState(env.DB, 0, 'announcement_history_v26_seeded', '1');
    }
    return db.listAnnouncementDrafts(env.DB, 10);
  }

  async function showAnnouncementList(ctx, note = '') {
    const kb = new InlineKeyboard()
      .text('✍️ Write a new announcement', 'a:annnew').row()
      .text('📝 Drafts', 'a:anndrafts').row()
      .text('⬅️ Admin panel', 'a:menu');
    return show(ctx, withNote(note, '📣 Announcements\n\nChoose an action:'), kb);
  }

  async function showAnnouncementDraftList(ctx, note = '') {
    const allDrafts = await ensureAnnouncementDrafts();
    // Show only the five most recent entries. Older drafts remain in D1 and are not deleted.
    const drafts = allDrafts.slice(0, 5);
    const kb = new InlineKeyboard();
    for (const draft of drafts) {
      const status = draft.status === 'posted' ? '📤' : draft.status === 'posting' ? '⏳' : '📝';
      kb.text(`${status} ${draft.title}`.slice(0, 60), `a:annopen:${draft.id}`).row();
    }
    kb.text('⬅️ Announcements', 'a:ann');
    const text = `📝 Announcement drafts\n\nShowing the 5 most recent drafts. This screen does not delete older saved drafts.\nYou can preview, edit, publish, or remove a draft from the bot list. Removing a draft never deletes a post already published in the channel.\n\n${note}`;
    return show(ctx, text.trim(), kb);
  }

  async function showAnnouncementDraft(ctx, draft, note = '') {
    if (!draft) return showAnnouncementDraftList(ctx, 'Draft not found.');
    const status = draft.status === 'posted' ? '📤 Published' : draft.status === 'posting' ? '⏳ Publishing' : '📝 Draft';
    const kb = new InlineKeyboard();
    if (draft.status !== 'posting') {
      kb.text('✏️ Edit draft', `a:annedit:${draft.id}`)
        .text(draft.channel_message_id ? '♻️ Update channel post' : '📤 Post', `a:annpost:${draft.id}`).row();
    }
    if (draft.status === 'posting') {
      kb.text('🔄 Refresh status', `a:annopen:${draft.id}`).row();
    } else {
      kb.text('🗑 Delete from bot', `a:anndelete:${draft.id}`).row();
    }
    kb.text('⬅️ Drafts', 'a:anndrafts');
    const provider = draft.provider ? `\n\n<i>Prepared by: ${escHtml(draft.provider)}</i>` : '';
    const channelText = withVersionFooter(announcementBody(draft), announcementVersion(draft));
    const body = `<b>${escHtml(draft.title)}</b> · <i>${status}</i>\n\n${channelText}${provider}${note ? `\n\n${escHtml(note)}` : ''}`;
    return show(ctx, body, kb, { parse_mode: 'HTML', disable_web_page_preview: true });
  }

  async function showBroadcastMenu(ctx, note = '') {
    const kb = new InlineKeyboard()
      .text('👥 All private users', 'a:bcall').row()
      .text('📢 One or more groups', 'a:bcgroups').row()
      .text('⬅️ Admin panel', 'a:menu');
    return show(ctx, `${note ? note + '\n\n' : ''}📢 Broadcast\n\nChoose where to send your message:`, kb);
  }

  async function showGroupBroadcastPicker(ctx, note = '') {
    const groups = await db.getAllLevelGroups(env.DB);
    if (!groups.length) return showBroadcastMenu(ctx, 'No registered groups found. Add groups first with /addgroup.');
    let selected = [];
    try { selected = JSON.parse(await db.getState(env.DB, 0, `group_bcast_selection_${ctx.from.id}`) || '[]'); } catch {}
    selected = [...new Set((Array.isArray(selected) ? selected : []).map(Number).filter(Number.isSafeInteger))];
    const kb = new InlineKeyboard();
    for (const group of groups) {
      const active = selected.includes(Number(group.chat_id));
      const label = `${active ? '✅' : '▫️'} ${(group.title || group.chat_id)} (${group.level})`.slice(0, 58);
      kb.text(label, `a:bcgt:${group.chat_id}`).row();
    }
    kb.text(`Continue (${selected.length})`, 'a:bcggo').row()
      .text('Clear selection', 'a:bcgclear').text('⬅️ Back', 'a:bc').row();
    return show(ctx, `📢 Group broadcast\n\nSelect one or more groups. Persian/Arabic text is allowed in admin broadcasts.\nSelected: ${selected.length}\n${note}`, kb);
  }

  bot.callbackQuery(/^a:/, async (ctx) => {
    await ctx.answerCallbackQuery().catch(() => {});
    if (ctx.chat?.type !== 'private') return;
    if (!isAdmin(ctx.from.id)) return denyAdmin(ctx);
    const [, act, a, b, c] = ctx.callbackQuery.data.split(':');

    if (act === 'menu') return showAdminMenu(ctx);
    if (act === 'settings') return showAdminSettings(ctx);
    if (act === 'overview' || act === 'sum' || act === 'grp') return showAdminOverview(ctx);
    if (act === 'aitest') {
      const loading = await ctx.reply('Testing configured AI providers…');
      const result = await ai.checkProviders(env);
      await ctx.api.deleteMessage(ctx.chat.id, loading.message_id).catch(() => {});
      return show(ctx, 'AI connection test\n\n' + result.join('\n'), aBack());
    }

    // ---- backup ----
    if (act === 'bk') {
      await doBackup(ctx);
      return;
    }

    // ---- broadcast destinations ----
    if (act === 'bc') return showBroadcastMenu(ctx);

    if (act === 'bcall') {
      const n = await db.countUsers(env.DB, seats.adminIds(env));
      await db.setState(env.DB, 0, `bcast_${ctx.from.id}`, String(seats.nowSec()));
      return show(ctx, `📢 Write the message for ${n} private users now. Admin accounts are excluded automatically.`,
        new InlineKeyboard().text('✖️ Cancel', 'a:bcx'));
    }

    if (act === 'bcx') {
      await db.delState(env.DB, 0, `bcast_${ctx.from.id}`);
      await db.delState(env.DB, 0, `bcdraft_${ctx.from.id}`);
      await showBroadcastMenu(ctx);
      return sendTemporary(ctx, '✖️ Broadcast cancelled.', {}, 30);
    }

    if (act === 'bcy') {
      const draft = await db.getState(env.DB, 0, `bcdraft_${ctx.from.id}`);
      if (!draft) return showBroadcastMenu(ctx, '❌ Nothing to send (the draft expired).');
      await db.delState(env.DB, 0, `bcdraft_${ctx.from.id}`);
      const n = await db.countUsers(env.DB, seats.adminIds(env));
      if (!n) return showBroadcastMenu(ctx, 'No eligible private users found. Admin accounts are excluded.');
      const id = await db.createBroadcast(env.DB, draft, ctx.from.id, n);
      await showAdminMenu(ctx);
      return sendTemporary(ctx, `✅ Broadcast #${id} queued for ${n} users. Admin accounts are excluded.`, {}, 30);
    }

    if (act === 'bcgroups') {
      return showGroupBroadcastPicker(ctx);
    }

    if (act === 'bcgt') {
      const chatId = Number(a);
      if (!Number.isSafeInteger(chatId)) return showGroupBroadcastPicker(ctx, 'Invalid group selection.');
      let selected = [];
      try { selected = JSON.parse(await db.getState(env.DB, 0, `group_bcast_selection_${ctx.from.id}`) || '[]'); } catch {}
      selected = Array.isArray(selected) ? selected.map(Number) : [];
      selected = selected.includes(chatId) ? selected.filter(x => x !== chatId) : [...selected, chatId];
      await db.setState(env.DB, 0, `group_bcast_selection_${ctx.from.id}`, JSON.stringify(selected));
      return showGroupBroadcastPicker(ctx);
    }

    if (act === 'bcgclear') {
      await db.delState(env.DB, 0, `group_bcast_selection_${ctx.from.id}`);
      return showGroupBroadcastPicker(ctx, 'Selection cleared.');
    }

    if (act === 'bcggo') {
      let selected = [];
      try { selected = JSON.parse(await db.getState(env.DB, 0, `group_bcast_selection_${ctx.from.id}`) || '[]'); } catch {}
      selected = [...new Set((Array.isArray(selected) ? selected : []).map(Number).filter(Number.isSafeInteger))];
      if (!selected.length) return showGroupBroadcastPicker(ctx, 'Select at least one group.');
      await db.setState(env.DB, 0, `group_bcast_input_${ctx.from.id}`, JSON.stringify({
        created_at: seats.nowSec(),
        chat_ids: selected,
      }));
      return show(ctx, `📢 Write the message for ${selected.length} selected group(s).\nPersian and Arabic text are allowed. The group language filter does not apply to admin broadcasts.`,
        new InlineKeyboard().text('✖️ Cancel', 'a:bcgcancel'));
    }

    if (act === 'bcgcancel') {
      await db.delState(env.DB, 0, `group_bcast_input_${ctx.from.id}`);
      await db.delState(env.DB, 0, `group_bcast_draft_${ctx.from.id}`);
      await db.delState(env.DB, 0, `group_bcast_selection_${ctx.from.id}`);
      await showBroadcastMenu(ctx);
      return sendTemporary(ctx, '✖️ Group broadcast cancelled.', {}, 30);
    }

    if (act === 'bcgpost') {
      let draft = null;
      try { draft = JSON.parse(await db.getState(env.DB, 0, `group_bcast_draft_${ctx.from.id}`) || 'null'); } catch {}
      if (!draft?.text || !Array.isArray(draft.chat_ids) || !draft.chat_ids.length) {
        return showBroadcastMenu(ctx, '❌ No group broadcast draft found.');
      }
      const chatIds = [...new Set(draft.chat_ids.map(Number).filter(Number.isSafeInteger))];
      const id = await db.createGroupBroadcast(env.DB, draft.text, chatIds, ctx.from.id, chatIds.length);
      await Promise.all([
        db.delState(env.DB, 0, `group_bcast_draft_${ctx.from.id}`),
        db.delState(env.DB, 0, `group_bcast_selection_${ctx.from.id}`),
      ]);
      await showAdminMenu(ctx);
      return sendTemporary(ctx, `✅ Group broadcast #${id} queued for ${chatIds.length} group(s). Persian/Arabic text is allowed.`, {}, 30);
    }

    // ---- send message to group ----
    if (act === 'grpmsg') {
      const groups = await db.getAllLevelGroups(env.DB);
      if (!groups.length) return show(ctx, 'No level groups registered.', aBack());
      const kb = new InlineKeyboard();
      for (const g of groups) {
        const label = `${g.title || g.chat_id} (${g.level})`.slice(0, 40);
        kb.text(label, `a:grpm:${g.chat_id}`).row();
      }
      kb.text('⬅️ Settings', 'a:settings');
      return show(ctx, '📤 Send Message to Group\n\nSelect a group:', kb);
    }

    if (act === 'grpm') {
      const chatId = Number(a);
      const group = await db.getLevelGroup(env.DB, chatId);
      if (!group) return showAdminMenu(ctx, 'Group not found.');
      await db.setState(env.DB, 0, `grpm_${ctx.from.id}`, String(chatId));
      const title = group.title || chatId;
      return show(ctx, `📤 Send Message to: ${title} (${group.level})\n\nWrite your message now (Farsi/English/German allowed - sent via bot so Persian filter won't delete it):`, new InlineKeyboard().text('✖️ Cancel', 'a:grpmsg'));
    }

    // ---- support inbox ----
    if (act === 'inb') {
      const rows = await db.listOpenSupport(env.DB, 8);
      const kb = new InlineKeyboard();
      for (const r of rows) {
        const who = r.first_name || r.username || r.user_id;
        kb.text(`#${r.id} ${who}: ${r.text.replace(/\s+/g, ' ').slice(0, 24)}`, `a:in:${r.id}`).row();
      }
      kb.text('⬅️ Admin panel', 'a:menu');
      return show(ctx, rows.length ? `📥 Open messages (${await db.countOpenSupport(env.DB)})` : '📥 Inbox is empty 🎉', kb);
    }

    if (act === 'in' || act === 'rp' || act === 'dn') {
      const msg = await db.getSupportMessage(env.DB, Number(a));
      if (!msg) return show(ctx, '❌ Message not found.', aBack());
      if (act === 'dn') {
        await db.setSupportStatus(env.DB, msg.id, 'done');
        return show(ctx, `✅ #${msg.id} marked as done.`, new InlineKeyboard().text('📥 Inbox', 'a:inb'));
      }
      if (act === 'rp') {
        await db.setState(env.DB, 0, `reply_${ctx.from.id}`, `${msg.id}:${seats.nowSec()}`);
        const kb = new InlineKeyboard().text('✖️ Cancel', 'a:rc');
        return ctx.reply(`✏️ Write your reply to ${msg.first_name || msg.user_id} (#${msg.id}) now:`, { reply_markup: kb });
      }
      const who = msg.first_name || msg.username || `User ${msg.user_id}`;
      const whoHtml = `<a href="tg://user?id=${Number(msg.user_id)}">${escHtml(who)}</a> (ID <code>${Number(msg.user_id)}</code>)`;
      const kb = new InlineKeyboard()
        .text('💬 Reply', `a:rp:${msg.id}`).text('✅ Done', `a:dn:${msg.id}`).row()
        .text('⬅️ Inbox', 'a:inb');
      return show(ctx, `📩 #${msg.id} · ${whoHtml} · ${msg.status}\n\n${escHtml(msg.text)}`, kb, { parse_mode: 'HTML' });
    }

    if (act === 'rc') {
      await db.delState(env.DB, 0, `reply_${ctx.from.id}`);
      return show(ctx, '✖️ Cancelled.', new InlineKeyboard().text('📥 Inbox', 'a:inb'));
    }

    if (act === 'ref') {
      await seats.expireInvites(bot, env);
      for (const l of Object.keys(LEVELS)) await seats.fillSeats(bot, env, l);
      return showAdminSettings(ctx, '✅ Links expired and seats refilled.');
    }

    // ---- missed-day limit ----
    if (act === 'miss') {
      const groups = (await db.getAllLevelGroups(env.DB)).filter((g) => g.level !== seats.EXCL);
      if (!groups.length) return show(ctx, 'No level groups yet.', aBack());
      const kb = new InlineKeyboard();
      for (const g of groups) kb.text(gTitle(g).slice(0, 40), `a:mg:${g.chat_id}`).row();
      kb.text('⬅️ Settings', 'a:settings');
      return show(ctx, 'Missed-day limit – which group?', kb);
    }

    if (act === 'mg' || act === 'mm') {
      const chatId = Number(a);
      if (act === 'mm') await db.setState(env.DB, chatId, 'max_missed', String(Math.min(15, Math.max(0, Number(b)))));
      const stored = await db.getState(env.DB, chatId, 'max_missed');
      const cur = stored === null ? seats.DEFAULT_MAX_MISSED : Number(stored);
      const kb = new InlineKeyboard();
      if (cur > 0) kb.text('−1', `a:mm:${chatId}:${cur - 1}`);
      if (cur < 15) kb.text('+1', `a:mm:${chatId}:${cur + 1}`);
      kb.row().text('⬅️ Back', 'a:miss');
      const info = cur
        ? `Members are removed after ${cur} missed report days per month.\n${cur >= 3 ? `(Warnings at ${cur - 2} and ${cur - 1}. ` : '('}Excused days don't count.)`
        : 'Missed-day kicks are OFF for this group.';
      return show(ctx, (act === 'mm' ? '✅ Saved.\n\n' : '') + info, kb);
    }

    // ---- character limit / excuse: pick a group ----
    if (act === 'lim' || act === 'exc') {
      const groups = await db.getAllLevelGroups(env.DB);
      if (!groups.length) return show(ctx, 'No level groups yet.', aBack());
      const kb = new InlineKeyboard();
      for (const g of groups) kb.text(gTitle(g).slice(0, 40), act === 'lim' ? `a:lg:${g.chat_id}` : `a:eg:${g.chat_id}:0`).row();
      kb.text('⬅️ Settings', 'a:settings');
      return show(ctx, act === 'lim' ? 'Which group?' : 'Excuse a member – which group?', kb);
    }

    if (act === 'lg' || act === 'lm') {
      const chatId = Number(a);
      if (act === 'lm') await db.setCharLimit(env.DB, chatId, Math.min(2000, Math.max(100, Number(b))));
      const cur = await db.getSettings(env.DB, chatId);
      const kb = new InlineKeyboard();
      for (const d of [-100, -50, 50, 100]) kb.text(`${d > 0 ? '+' : ''}${d}`, `a:lm:${chatId}:${cur + d}`);
      kb.row().text('⬅️ Back', 'a:lim');
      return show(ctx, `${act === 'lm' ? '✅ Saved.\n\n' : ''}Minimum report length: ${cur} characters`, kb);
    }

    // ---- excuse ----
    if (act === 'eg') {
      const chatId = Number(a);
      const page = Number(b) || 0;
      const PAGE = 8;
      const total = await db.countMembers(env.DB, chatId);
      const members = await db.getMembersPage(env.DB, chatId, PAGE, page * PAGE);
      const kb = new InlineKeyboard();
      for (const m of members) kb.text(String(m.username || m.user_id).slice(0, 30), `a:ex:${chatId}:${m.user_id}`).row();
      if (page > 0) kb.text('◀️', `a:eg:${chatId}:${page - 1}`);
      if ((page + 1) * PAGE < total) kb.text('▶️', `a:eg:${chatId}:${page + 1}`);
      kb.row().text('⬅️ Back', 'a:exc');
      return show(ctx, members.length ? 'Pick a member:' : 'No known members yet.', kb);
    }

    if (act === 'ex') {
      const kb = new InlineKeyboard()
        .text('Today', `a:ed:${a}:${b}:0`).text('Yesterday', `a:ed:${a}:${b}:1`).row()
        .text('⬅️ Back', `a:eg:${a}:0`);
      return show(ctx, 'Excuse for which day?', kb);
    }

    if (act === 'ed') {
      const date = DateTime.fromISO(logic.todayTehran()).minus({ days: Number(c) }).toISODate();
      await db.addExcuse(env.DB, Number(a), Number(b), date);
      await refreshDailyStatus(bot, env.DB, Number(a)).catch(e => console.error('daily status refresh after excuse failed', e?.message || e));
      const excusedUser = await db.getUser(env.DB, Number(b));
      const excusedName = excusedUser?.first_name || excusedUser?.username || `User ${b}`;
      return show(ctx, `🟡 Excused <a href="tg://user?id=${Number(b)}">${escHtml(excusedName)}</a> (ID <code>${Number(b)}</code>) for ${date}. ✅`, new InlineKeyboard().text('⬅️ Settings', 'a:settings'), { parse_mode: 'HTML' });
    }

    // ---- dictionary moderation ----
    if (act === 'dict') {
      const page = Number(a) || 0;
      const PAGE = 6;
      const suggestions = await db.getPendingDictionary(env.DB, PAGE, page * PAGE);
      const total = await db.countPendingDictionary(env.DB);
      const kb = new InlineKeyboard();
      for (const s of suggestions) {
        // Preview the German headword with its English gloss; no German re-translation is needed.
        const preview = `${s.word} = ${s.meaning_en}`.replace(/\*/g, '').slice(0, 40);
        kb.text(`#${s.id} ${preview}`, `a:dv:${s.id}`).row();
      }
      if (page > 0) kb.text('◀️', `a:dict:${page - 1}`);
      if ((page + 1) * PAGE < total) kb.text('▶️', `a:dict:${page + 1}`);
      kb.row().text('⬅️ Settings', 'a:settings');
      return show(ctx, suggestions.length ? '📚 Pending dictionary suggestions:' : '📚 No pending suggestions.', kb);
    }

    if (act === 'dv') {
      const s = await db.getDictionarySuggestion(env.DB, Number(a));
      if (!s) return show(ctx, '❌ Not found.', new InlineKeyboard().text('📚 Dictionary', 'a:dict'));
      // Fetch user details for display
      const suggester = await db.getUser(env.DB, s.user_id);
      const suggesterName = suggester ? (suggester.first_name || suggester.username || `User ${s.user_id}`) : `User ${s.user_id}`;
      const suggesterHtml = `<a href="tg://user?id=${Number(s.user_id)}">${escHtml(suggesterName)}</a> (ID <code>${Number(s.user_id)}</code>)`;
      const kb = dictionarySuggestionKeyboard(s.id)
        .row().text('⬅️ Back', 'a:dict');
      return show(ctx, `📚 Suggestion #${s.id}\n\n<b>Word:</b> ${ai.toTelegramHtml(s.word)}\n<b>🇮🇷 Persian:</b> ${ai.toTelegramHtml(s.meaning_fa)}\n<b>🇬🇧 English:</b> ${ai.toTelegramHtml(s.meaning_en)}\n<b>Suggested by:</b> ${escHtml(suggesterName)} (ID ${s.user_id})\n<b>Date:</b> ${new Date(s.created_at * 1000).toISOString().slice(0, 19).replace('T', ' ')}`, kb, { parse_mode: 'HTML' });
    }

    if (act === 'dl') {
      const suggestion = await db.getDictionarySuggestion(env.DB, Number(a));
      if (!suggestion || suggestion.status !== 'pending') return showAdminSettings(ctx, 'This dictionary suggestion is no longer pending.');
      const message = ctx.callbackQuery?.message;
      if (message?.message_id) {
        const original = String(message.text || message.caption || '');
        await ctx.api.editMessageText(ctx.chat.id, message.message_id,
          `${original}\n\n⏳ Deferred — this suggestion remains pending in the Dictionary panel.`,
          { parse_mode: 'HTML', reply_markup: { inline_keyboard: [] } }).catch(() => {});
      }
      return;
    }

    if (act === 'de') {
      const suggestion = await db.getDictionarySuggestion(env.DB, Number(a));
      if (!suggestion || suggestion.status !== 'pending') return showAdminSettings(ctx, 'This dictionary suggestion is no longer pending.');
      const originalMessageId = Number(ctx.callbackQuery?.message?.message_id || 0);
      await db.setState(env.DB, 0, `dict_edit_${ctx.from.id}`, JSON.stringify({
        suggestion_id: Number(suggestion.id), chat_id: Number(ctx.chat.id),
        message_id: originalMessageId, started_at: seats.nowSec(), prompt_message_id: 0,
      }));
      await ctx.editMessageReplyMarkup({ reply_markup: new InlineKeyboard().text('✖️ Cancel edit', `a:decancel:${suggestion.id}`) }).catch(() => {});
      const prompt = await ctx.reply(`✏️ Editing dictionary suggestion #${suggestion.id}. Send the corrected German word or short phrase (maximum 120 characters). The bot will regenerate its Persian and English translations.`);
      await db.setState(env.DB, 0, `dict_edit_${ctx.from.id}`, JSON.stringify({
        suggestion_id: Number(suggestion.id), chat_id: Number(ctx.chat.id),
        message_id: originalMessageId, started_at: seats.nowSec(), prompt_message_id: Number(prompt.message_id || 0),
      }));
      return;
    }

    if (act === 'decancel') {
      const raw = await db.getState(env.DB, 0, `dict_edit_${ctx.from.id}`);
      let editState = null;
      try { editState = JSON.parse(raw || 'null'); } catch {}
      await db.delState(env.DB, 0, `dict_edit_${ctx.from.id}`);
      if (editState?.prompt_message_id) await bot.api.deleteMessage(ctx.chat.id, Number(editState.prompt_message_id)).catch(() => {});
      const suggestion = await db.getDictionarySuggestion(env.DB, Number(a));
      if (suggestion?.status === 'pending') {
        return ctx.editMessageText(await dictionarySuggestionAdminText(suggestion), {
          parse_mode: 'HTML', reply_markup: dictionarySuggestionKeyboard(suggestion.id),
          disable_web_page_preview: true,
        }).catch(() => {});
      }
      return;
    }

    if (act === 'dy' || act === 'dx') {
      const id = Number(a);
      const approve = act === 'dy';
      await db.updateDictionaryStatus(env.DB, id, approve ? 'approved' : 'rejected');
      await db.setQuizDailyLimit(env.DB, await db.getQuizDailyLimit(env.DB)); // refresh cache
      return show(ctx, approve ? '✅ Approved – word will appear in quizzes.' : '❌ Rejected.',
        new InlineKeyboard().text('📚 Dictionary', 'a:dict'));
    }

    // ---- quiz daily limit ----
    if (act === 'quiz') {
      const cur = await db.getQuizDailyLimit(env.DB);
      const kb = new InlineKeyboard()
        .text('−1', `a:ql:${Math.max(0, cur - 1)}`).text('+1', `a:ql:${cur + 1}`).row()
        .text('⬅️ Settings', 'a:settings');
      return show(ctx, `🎯 Daily quiz limit per user: ${cur}`, kb);
    }

    if (act === 'ql') {
      const val = Math.max(0, Math.min(10, Number(a)));
      await db.setQuizDailyLimit(env.DB, val);
      const kb = new InlineKeyboard()
        .text('−1', `a:ql:${Math.max(0, val - 1)}`).text('+1', `a:ql:${val + 1}`).row()
        .text('⬅️ Settings', 'a:settings');
      return show(ctx, `✅ Quiz daily limit set to ${val}.`, kb);
    }

    // ---- announcement draft manager ----
    if (act === 'ann' && !a) return showAnnouncementList(ctx);
    if (act === 'anndrafts') return showAnnouncementDraftList(ctx);

    if (act === 'annnew') {
      await db.setState(env.DB, 0, `ann_new_${ctx.from.id}`, String(seats.nowSec()));
      return show(ctx,
        '✍️ Write a new channel announcement\n\nSend the complete message in your next message. The bot will save it as a draft, show you a preview, and wait for you to press Post. Supported formatting includes bold, italic, code, links and Markdown.\n\nYour text will be posted by Strenger Lehrer with the current version footer.',
        new InlineKeyboard().text('✖️ Cancel', 'a:annnewcancel'),
        { parse_mode: 'HTML' });
    }

    if (act === 'annnewcancel') {
      await db.delState(env.DB, 0, `ann_new_${ctx.from.id}`);
      return showAnnouncementList(ctx, 'New announcement cancelled.');
    }

    if (act === 'anndelete') {
      const draft = await db.getAnnouncementDraft(env.DB, Number(a));
      if (!draft) return showAnnouncementDraftList(ctx, 'Draft not found.');
      if (draft.status === 'posting') return showAnnouncementDraft(ctx, draft, '⚠️ This announcement is currently being published and cannot be deleted yet.');
      const kb = new InlineKeyboard()
        .text('🗑 Delete from bot only', `a:anndelconfirm:${draft.id}`).row()
        .text('✖️ Keep announcement', `a:annopen:${draft.id}`);
      return show(ctx,
        `<b>Delete this announcement from the bot?</b>\n\n${escHtml(draft.title)}\n\nThis removes only the draft entry from the bot's Announcements list. <b>It will NOT delete or edit any message already published in the Telegram channel.</b>`,
        kb, { parse_mode: 'HTML' });
    }

    if (act === 'anndelconfirm') {
      const draftId = Number(a);
      const draft = await db.getAnnouncementDraft(env.DB, draftId);
      if (!draft) return showAnnouncementDraftList(ctx, 'This draft is already gone.');
      if (draft.status === 'posting') return showAnnouncementDraft(ctx, draft, '⚠️ This announcement is currently being published and cannot be deleted yet.');
      const deleted = await db.deleteAnnouncementDraft(env.DB, draftId);
      return showAnnouncementDraftList(ctx, deleted
        ? '🗑 Removed from the bot only. Any existing channel post remains untouched.'
        : '❌ Could not delete this draft. Please refresh and try again.');
    }

    if (act === 'annopen') {
      const draft = await db.getAnnouncementDraft(env.DB, Number(a));
      if (String(draft?.slug || '').startsWith('release-')) {
        // Opening a release draft clears all outstanding release reminders for
        // this admin (including stale notices from earlier deployments).
        const reminders = await db.getReleaseReminderStates(env.DB, ctx.from.id);
        for (const reminder of reminders) {
          const reminderId = Number(reminder.value);
          if (Number.isSafeInteger(reminderId) && reminderId > 0) {
            await ctx.api.deleteMessage(ctx.chat.id, reminderId).catch(() => {});
          }
          // Keep an idempotency marker so the next cron tick does not resend
          // a reminder that the admin has already opened.
          await db.setState(env.DB, 0, reminder.key, 'opened');
        }
      }
      return showAnnouncementDraft(ctx, draft);
    }

    if (act === 'anneditcancel') {
      await db.delState(env.DB, 0, `ann_edit_${ctx.from.id}`);
      return showAnnouncementDraft(ctx, await db.getAnnouncementDraft(env.DB, Number(a)));
    }

    if (act === 'annedit') {
      const draft = await db.getAnnouncementDraft(env.DB, Number(a));
      if (!draft) return showAnnouncementDraftList(ctx, 'Draft not found.');
      await db.setState(env.DB, 0, `ann_edit_${ctx.from.id}`, `${draft.id}:${seats.nowSec()}`);
      return show(ctx,
        `✏️ Editing: ${draft.title}\n\nSend the complete replacement message now. You may use Telegram HTML (<b>, <i>, <code>, <a href="https://…">) or Markdown (**bold**, *italic*). It will be converted to Telegram HTML and saved as the new draft.`,
        new InlineKeyboard().text('✖️ Cancel', `a:anneditcancel:${draft.id}`));
    }

    if (act === 'annpost' || act === 'annnewpost') {
      const draftId = Number(a);
      let draft = await db.getAnnouncementDraft(env.DB, draftId);
      if (!draft) return showAnnouncementDraftList(ctx, 'Draft not found.');
      const publicBody = announcementBody(draft);
      if (!publicBody) {
        return showAnnouncementDraft(ctx, draft, '⚠️ This draft contains no user-facing update after admin-only content is removed. Add a public user update before publishing.');
      }
      const channelText = withVersionFooter(publicBody, announcementVersion(draft));
      const locked = await db.markAnnouncementPosting(env.DB, draftId);
      if (!locked) return showAnnouncementDraft(ctx, await db.getAnnouncementDraft(env.DB, draftId), 'This announcement is already being published. Refresh in a moment.');
      try {
        if (channelText !== draft.text) {
          draft = await db.updateAnnouncementDraft(env.DB, draftId, channelText, draft.provider);
        }
        let messageId;
        if (act === 'annpost' && draft.channel_message_id) {
          const html = ai.toTelegramHtml(channelText);
          await bot.api.editMessageText(ANNOUNCE_CHANNEL, draft.channel_message_id, html, {
            parse_mode: 'HTML',
            disable_web_page_preview: true,
          });
          messageId = draft.channel_message_id;
          await ai.updateStoredChannelMessage(env, messageId, html);
        } else {
          const posted = await ai.postToChannel(bot, env, channelText);
          messageId = posted.message_id;
        }
        const updated = await db.markAnnouncementPosted(env.DB, draftId, messageId);
        // If this was a deployment-generated release draft, remove its standalone
        // reminder unless that message has already become the current admin panel.
        if (String(updated?.slug || '').startsWith('release-')) {
          const versionId = String(updated.slug).slice('release-'.length);
          for (const adminId of seats.adminIds(env)) {
            const reminderKey = `release_admin_notice_${versionId}_${adminId}`;
            const reminderId = Number(await db.getState(env.DB, 0, reminderKey) || 0);
            const currentScreen = Number(await db.getState(env.DB, adminId, 'last_screen') || 0);
            if (reminderId && reminderId !== currentScreen) await bot.api.deleteMessage(adminId, reminderId).catch(() => {});
            await db.delState(env.DB, 0, reminderKey);
          }
        }
        return showAnnouncementDraft(ctx, updated, '✅ Published successfully.');
      } catch (e) {
        await db.restoreAnnouncementDraft(env.DB, draftId);
        const kb = new InlineKeyboard()
          .text('📤 Post as a new message', `a:annnewpost:${draftId}`).row()
          .text('⬅️ Drafts', 'a:anndrafts');
        return show(ctx, `❌ Could not publish/update this announcement:\n${escHtml(e?.description || e?.message || e)}\n\nYour draft has been preserved. You can try posting it as a new message.`,
          kb, { parse_mode: 'HTML' });
      }
    }

    // ---- grouped report-word suggestions from users ----
    if (act === 'words') {
      const batches = await db.listPendingReportWordBatches(env.DB, 20);
      const kb = new InlineKeyboard();
      for (const batch of batches) {
        let words = [];
        try { words = JSON.parse(batch.words || '[]'); } catch {}
        const name = batch.first_name || batch.username || `User ${batch.user_id}`;
        kb.text(`👤 ${name} · ${batch.report_date} · ${words.length} words`.slice(0, 60), `a:wordbatch:${batch.id}`).row();
      }
      kb.text('⬅️ Admin panel', 'a:menu');
      return show(ctx, batches.length ? `📥 Words suggested by users\n\n${batches.length} pending report submission(s). Each report is grouped into one review message.` : '📥 No pending user word suggestions.', kb);
    }

    if (act === 'wordbatch') {
      const batch = await db.getReportWordBatch(env.DB, Number(a));
      if (!batch || batch.status !== 'pending') return show(ctx, 'This word submission is no longer pending.', new InlineKeyboard().text('📥 Word suggestions', 'a:words'));
      let words = [];
      try { words = JSON.parse(batch.words || '[]'); } catch {}
      const name = batch.first_name || batch.username || `User ${batch.user_id}`;
      const who = `<a href="tg://user?id=${Number(batch.user_id)}">${escHtml(name)}</a> (ID: <code>${Number(batch.user_id)}</code>)`;
      const body = `<b>📥 Words suggested by user</b>\n\n👤 ${who}\n📅 ${escHtml(batch.report_date)}\n\n` +
        words.map((w, i) => `${i + 1}. <b>${ai.toTelegramHtml(w.word)}</b>\n   🇮🇷 ${ai.toTelegramHtml(w.fa)}\n   🇬🇧 ${ai.toTelegramHtml(w.en)}\n   <i>${ai.toTelegramHtml(w.context || '')}</i>`).join('\n\n');
      const kb = new InlineKeyboard()
        .text('✅ Approve all', `a:wordapprove:${batch.id}`)
        .text('❌ Reject all', `a:wordreject:${batch.id}`).row()
        .text('⬅️ Word suggestions', 'a:words');
      return show(ctx, body, kb, { parse_mode: 'HTML', disable_web_page_preview: true });
    }

    if (act === 'wordapprove' || act === 'wordreject') {
      const batch = await db.getReportWordBatch(env.DB, Number(a));
      if (!batch || batch.status !== 'pending') return show(ctx, 'This word submission is no longer pending.', new InlineKeyboard().text('📥 Word suggestions', 'a:words'));
      if (act === 'wordapprove') {
        let words = [];
        try { words = JSON.parse(batch.words || '[]'); } catch {}
        for (const word of words) {
          await db.addDictionarySuggestion(env.DB, batch.user_id, {
            word: word.word, fa: word.fa, en: word.en, de: word.de,
            wrong_fa: word.wrong_fa || [], wrong_en: word.wrong_en || [], wrong_de: word.wrong_de || [],
          }, seats.nowSec(), 'approved');
        }
        await db.setReportWordBatchStatus(env.DB, batch.id, 'approved', ctx.from.id, seats.nowSec());
        const approvedKb = new InlineKeyboard()
          .text('📥 Word suggestions', 'a:words').row()
          .text('⬅️ Admin panel', 'a:menu');
        return show(ctx, `✅ Approved ${words.length} word(s) from ${batch.first_name || batch.username || batch.user_id}. They are now available for vocabulary quizzes.`, approvedKb);
      }
      await db.setReportWordBatchStatus(env.DB, batch.id, 'rejected', ctx.from.id, seats.nowSec());
      const rejectedKb = new InlineKeyboard()
        .text('📥 Word suggestions', 'a:words').row()
        .text('⬅️ Admin panel', 'a:menu');
      return show(ctx, `❌ Word suggestions from ${batch.first_name || batch.username || batch.user_id} rejected.`, rejectedKb);
    }

    // ---- FAQ Management ----
    if (act === 'faq' && !a) {
      const faq = await db.getFAQ(env.DB);
      const kb = new InlineKeyboard();
      if (faq.length) {
        faq.forEach((f, i) => {
          kb.text(`${i+1}. ${f.question.slice(0, 30)}...`, `a:faq:edit:${i}`).row();
        });
      }
      kb.text('➕ Add FAQ', 'a:faq:add').row();
      kb.text('📋 Groq Abuse Logs', 'a:faq:logs').row();
      kb.text('📥 Download Chatbot Logs (CSV)', 'a:faq:download').row();
      kb.text('🚫 Banned Users', 'a:faq:banned').row();
      kb.text('⬅️ Settings', 'a:settings');
      let text = '📋 FAQ Management\n\n';
      if (faq.length) {
        faq.forEach((f, i) => {
          text += `${i+1}. ❓ ${f.question}\n   💡 ${f.answer.slice(0, 100)}...\n   🌐 ${f.lang}\n\n`;
        });
      } else {
        text += 'No FAQ entries yet.\n\n';
      }
      return show(ctx, text, kb);
    }

    if (act === 'faq' && a === 'add') {
      await db.setState(env.DB, 0, `faq_add_${ctx.from.id}`, 'question');
      return show(ctx, '📝 Enter the FAQ question:', new InlineKeyboard().text('✖️ Cancel', 'a:faq'));
    }

    if (act === 'faq' && a === 'edit') {
      const index = Number(b);
      const faq = await db.getFAQ(env.DB);
      const entry = faq[index];
      if (!entry) return showAdminSettings(ctx, 'FAQ entry not found.');
      const kb = new InlineKeyboard()
        .text('✏️ Edit Question', `a:faq:editq:${index}`)
        .text('✏️ Edit Answer', `a:faq:edita:${index}`)
        .row()
        .text('🗑 Delete', `a:faq:del:${index}`)
        .row()
        .text('⬅️ Back', 'a:faq');
      return show(ctx, `📋 Edit FAQ #${index+1}\n\n❓ Question: ${entry.question}\n💡 Answer: ${entry.answer}\n🌐 Lang: ${entry.lang}`, kb);
    }

    if (act === 'faq' && a === 'editq') {
      const index = Number(b);
      await db.setState(env.DB, 0, `faq_editq_${ctx.from.id}`, String(index));
      return show(ctx, '📝 Enter new question:', new InlineKeyboard().text('✖️ Cancel', 'a:faq'));
    }

    if (act === 'faq' && a === 'edita') {
      const index = Number(b);
      await db.setState(env.DB, 0, `faq_edita_${ctx.from.id}`, String(index));
      return show(ctx, '📝 Enter new answer:', new InlineKeyboard().text('✖️ Cancel', 'a:faq'));
    }

    if (act === 'faq' && a === 'del') {
      const index = Number(b);
      await db.deleteFAQEntry(env.DB, index);
      return showAdminSettings(ctx, '✅ FAQ entry deleted.');
    }

    if (act === 'faq' && a === 'download') {
      const logs = await db.getAiSupportLogs(env.DB, 10000);
      if (!logs.length) return show(ctx, 'No chatbot conversations have been logged yet.', new InlineKeyboard().text('⬅️ Back', 'a:faq'));
      const columns = ['id', 'created_at_utc', 'feature', 'user_id', 'name', 'username', 'language', 'provider', 'question', 'answer'];
      const csvCell = value => `"${String(value ?? '').replace(/"/g, '""')}"`;
      const encoder = new TextEncoder();
      let selected = logs.slice(0, 10000);
      let bytes;
      do {
        const rows = selected.slice().reverse().map(row => [
          row.id, new Date(Number(row.created_at) * 1000).toISOString(), row.feature || 'ai_support', row.user_id,
          row.first_name || row.username || `User ${row.user_id}`, row.username || '', row.lang,
          row.provider || '', row.question, row.answer,
        ]);
        const csv = '\uFEFF' + [columns, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n');
        bytes = encoder.encode(csv);
        if (bytes.byteLength <= 45 * 1024 * 1024 || selected.length <= 1) break;
        selected = selected.slice(0, Math.max(1, Math.floor(selected.length / 2)));
      } while (true);
      if (bytes.byteLength > 45 * 1024 * 1024) return show(ctx, 'The export is too large to send as one Telegram file. Please export again after reducing the log size.', new InlineKeyboard().text('⬅️ Back', 'a:faq'));
      const file = new InputFile(bytes, `reportbot-chatbot-conversations-${new Date().toISOString().slice(0, 10)}.csv`);
      await ctx.replyWithDocument(file, { caption: `📥 Chatbot conversation log · ${selected.length} latest records. Includes AI Support, report revisions and dictionary exchanges with user names, IDs, language, provider, messages and responses.` });
      return show(ctx, '✅ Chatbot conversation log exported as CSV.', new InlineKeyboard().text('⬅️ FAQ / AI Logs', 'a:faq'));
    }

    // ---- Groq Abuse Logs ----
    if (act === 'faq' && a === 'logs') {
      const logs = await db.getGroqAbuseLogs(env.DB, 20);
      let text = '📋 Groq Abuse Logs (last 20):\n\n';
      if (logs.length) {
        for (const [i, log] of logs.entries()) {
          const date = new Date(log.timestamp).toLocaleString();
          const user = await db.getUser(env.DB, log.user_id);
          const name = user?.first_name || user?.username || `User ${log.user_id}`;
          const mention = `<a href="tg://user?id=${Number(log.user_id)}">${escHtml(name)}</a> (ID <code>${Number(log.user_id)}</code>)`;
          text += `${i+1}. 👤 ${mention} | ${escHtml(date)}\n   🚨 ${escHtml(log.reason)}\n   💬 User: ${escHtml(String(log.user_message).slice(0, 100))}…\n   🤖 Bot: ${escHtml(String(log.bot_response).slice(0, 100))}…\n\n`;
        }
      } else {
        text += 'No abuse logs yet.';
      }
      return show(ctx, text, new InlineKeyboard().text('⬅️ Back', 'a:faq'), { parse_mode: 'HTML' });
    }

    // ---- Banned Users ----
    if (act === 'faq' && a === 'banned') {
      const banned = await db.getGroqBannedUsers(env.DB);
      const kb = new InlineKeyboard();
      let text = banned.length ? '🚫 Groq-Banned Users:\n\n' : 'No banned users.';
      for (const id of banned) {
        const user = await db.getUser(env.DB, id);
        const name = user?.first_name || user?.username || `User ${id}`;
        kb.text(`🚫 ${name}`.slice(0, 50), `a:faq:unban:${id}`).row();
        text += `• <a href="tg://user?id=${Number(id)}">${escHtml(name)}</a> (ID <code>${Number(id)}</code>)\n`;
      }
      kb.text('⬅️ Back', 'a:faq');
      return show(ctx, text, kb, { parse_mode: 'HTML' });
    }

    if (act === 'faq' && a === 'unban') {
      const userId = Number(b);
      await db.unbanGroqUser(env.DB, userId);
      const target = await db.getUser(env.DB, userId);
      const name = target?.first_name || target?.username || `User ${userId}`;
      return show(ctx, `✅ <a href="tg://user?id=${userId}">${escHtml(name)}</a> (ID <code>${userId}</code>) unbanned from Groq.`, aBack(), { parse_mode: 'HTML' });
    }

    // ---- AI Moderation Actions ----
    if (act === 'ai' && a === 'ban') {
      const userId = Number(b);
      await db.banGroqUser(env.DB, userId);
      const target = await db.getUser(env.DB, userId);
      const name = target?.first_name || target?.username || `User ${userId}`;
      return show(ctx, `🚫 <a href="tg://user?id=${userId}">${escHtml(name)}</a> (ID <code>${userId}</code>) banned from AI support.`, aBack(), { parse_mode: 'HTML' });
    }

    if (act === 'ai' && a === 'warn') {
      const userId = Number(b);
      // Log the warning
      await db.logGroqAbuse(env.DB, userId, '', '', 'admin_warn: User warned by admin');
      // Try to notify user
      try {
        await bot.api.sendMessage(userId, '⚠️ You have been warned by admin for policy violation. Further violations may result in a ban from AI support.');
      } catch {}
      const target = await db.getUser(env.DB, userId);
      const name = target?.first_name || target?.username || `User ${userId}`;
      return show(ctx, `⚠️ <a href="tg://user?id=${userId}">${escHtml(name)}</a> (ID <code>${userId}</code>) warned.`, aBack(), { parse_mode: 'HTML' });
    }

    if (act === 'ai' && a === 'dismiss') {
      const userId = Number(b);
      const target = await db.getUser(env.DB, userId);
      const name = target?.first_name || target?.username || `User ${userId}`;
      return show(ctx, `✅ Alert for <a href="tg://user?id=${userId}">${escHtml(name)}</a> (ID <code>${userId}</code>) dismissed.`, aBack(), { parse_mode: 'HTML' });
    }

    // ---- Vocabulary Admin ----
    if (act === 'vocab' && !a) {
      const pending = await db.getPendingVocabSuggestions(env.DB);
      const kb = new InlineKeyboard()
        .text(t('en', 'vocab_level_a2'), 'a:vocab:level:A2')
        .text(t('en', 'vocab_level_b1'), 'a:vocab:level:B1')
        .row()
        .text(t('en', 'vocab_level_b2c1'), 'a:vocab:level:B2C1')
        .text(t('en', 'vocab_level_a2') + ' (EXCL)', 'a:vocab:level:EXCL')
        .row()
        .text(t('en', 'b_view_approved'), 'a:vocab:approved')
        .row()
        .text('⬅️ Settings', 'a:settings');
      let text = t('en', 'vocab_pending_title') + '\n\n';
      if (pending.length) {
        text += `Total: ${pending.length} pending\n\n`;
      } else {
        text += t('en', 'vocab_empty') + '\n\n';
      }
      text += 'Select a level to view suggestions:';
      return show(ctx, text, kb);
    }

    if (act === 'vocab' && a === 'level') {
      const level = b;
      const pending = await db.getPendingVocabSuggestions(env.DB);
      const filtered = pending.filter(s => s.level === level);
      const kb = new InlineKeyboard();
      for (const s of filtered) {
        kb.text(`🇩🇪 ${String(s.german).replace(/\*/g, '')} → 🇮🇷 ${String(s.meaning_fa).replace(/\*/g, '')}`, `a:vocab:view:${s.id}`).row();
      }
      kb.text('⬅️ Back', 'a:vocab');
      let text = `📚 <b>${level} suggestions:</b>\n\n`;
      if (filtered.length) {
        for (const [i, s] of filtered.entries()) {
          const suggester = await db.getUser(env.DB, s.user_id);
          const name = suggester?.first_name || suggester?.username || `User ${s.user_id}`;
          const mention = `<a href="tg://user?id=${Number(s.user_id)}">${escHtml(name)}</a> (ID <code>${Number(s.user_id)}</code>)`;
          text += `${i+1}. <b>${ai.toTelegramHtml(s.german)}</b> → 🇮🇷 ${ai.toTelegramHtml(s.meaning_fa)} | 🇬🇧 ${ai.toTelegramHtml(s.meaning_en)} | 🇩🇪 ${ai.toTelegramHtml(s.meaning_de)}\n`;
          text += `   <i>Context: ${ai.toTelegramHtml(s.context)}</i>\n`;
          text += `   <i>From: ${mention}</i>\n\n`;
        }
      } else {
        text += t('en', 'vocab_empty');
      }
      return show(ctx, text, kb, { parse_mode: 'HTML' });
    }

    if (act === 'vocab' && a === 'view') {
      const suggestion = await db.getVocabSuggestionById(env.DB, b);
      if (!suggestion) return showAdminSettings(ctx, 'Suggestion not found.');
      const kb = new InlineKeyboard()
        .text(t('en', 'b_approve'), `a:vocab:approve:${suggestion.id}`)
        .text(t('en', 'b_reject'), `a:vocab:reject:${suggestion.id}`)
        .row()
        .text('⬅️ Back', `a:vocab:level:${suggestion.level}`);
      const suggester = await db.getUser(env.DB, suggestion.user_id);
      const suggesterName = suggester?.first_name || suggester?.username || `User ${suggestion.user_id}`;
      const suggesterHtml = `<a href="tg://user?id=${Number(suggestion.user_id)}">${escHtml(suggesterName)}</a> (ID <code>${Number(suggestion.user_id)}</code>)`;
      const text = `📚 <b>Vocabulary Suggestion</b>\n\n` +
        `<b>${t('en', 'vocab_word')}:</b> ${ai.toTelegramHtml(suggestion.german)}\n` +
        `<b>${t('en', 'vocab_meaning_fa')}:</b> ${ai.toTelegramHtml(suggestion.meaning_fa)}\n` +
        `<b>${t('en', 'vocab_meaning_en')}:</b> ${ai.toTelegramHtml(suggestion.meaning_en)}\n` +
        `<b>${t('en', 'vocab_meaning_de')}:</b> ${ai.toTelegramHtml(suggestion.meaning_de)}\n` +
        `<b>${t('en', 'vocab_context')}:</b> ${ai.toTelegramHtml(suggestion.context)}\n` +
        `<b>${t('en', 'vocab_user')}:</b> ${suggesterHtml}\n` +
        `<b>Level:</b> ${escHtml(suggestion.level)}\n`;
      return show(ctx, text, kb, { parse_mode: 'HTML' });
    }

    if (act === 'vocab' && a === 'approve') {
      await db.approveVocabSuggestion(env.DB, b);
      return showAdminSettings(ctx, t('en', 'vocab_approved'));
    }

    if (act === 'vocab' && a === 'reject') {
      await db.rejectVocabSuggestion(env.DB, b);
      return showAdminSettings(ctx, t('en', 'vocab_rejected'));
    }

    if (act === 'vocab' && a === 'approved') {
      const approved = await db.getApprovedVocabSuggestions(env.DB);
      const kb = new InlineKeyboard().text('⬅️ Back', 'a:vocab');
      let text = t('en', 'vocab_approved_title') + '\n\n';
      if (approved.length) {
        approved.slice(0, 20).forEach((s, i) => {
          text += `${i+1}. <b>${ai.toTelegramHtml(s.german)}</b> → 🇮🇷 ${ai.toTelegramHtml(s.meaning_fa)} | 🇬🇧 ${ai.toTelegramHtml(s.meaning_en)} | 🇩🇪 ${ai.toTelegramHtml(s.meaning_de)}\n`;
        });
        if (approved.length > 20) text += `\n... and ${approved.length - 20} more`;
      } else {
        text += 'No approved vocabulary yet.';
      }
      return show(ctx, text, kb, { parse_mode: 'HTML' });
    }

    // ---- Versioned Rules & Consent PDF ----
    if (act === 'rules' && !a) {
      const text = `📜 <b>Rules & Consent Document</b>\n\nCurrent rules version: <code>${RULES_VERSION}</code>\nPDF languages: English and Persian.\n\nThe document is sent during first-use onboarding and its acceptance is stored in D1. Rules are maintained as a versioned source document; changing the policy requires updating the PDF, bumping RULES_VERSION, and deploying a new release.`;
      const kb = new InlineKeyboard().text('📄 Send current PDF to me', 'a:rules:pdf').row()
        .text('⬅️ Settings', 'a:settings');
      return show(ctx, text, kb, { parse_mode: 'HTML' });
    }

    if (act === 'rules' && a === 'pdf') {
      await ctx.replyWithDocument(new InputFile(rulesPdfBytes(), 'Strenger-Lehrer-Rules-EN-FA.pdf'), {
        caption: 'Current Strenger Lehrer Rules & Data PDF.',
      });
      return showAdminSettings(ctx, 'Current rules PDF sent.');
    }

    if (act === 'rules' && (a === 'edit' || a === 'reset')) {
      return show(ctx, `The old editable rules text is retired. The active policy is the versioned bilingual PDF (${RULES_VERSION}).`,
        new InlineKeyboard().text('📄 Send current PDF to me', 'a:rules:pdf').row().text('⬅️ Settings', 'a:settings'));
    }

    // ---- Texts & Settings Editor ----
    // Specific handlers first (more specific conditions before generic)
    if (act === 'texts' && !a) {
      const kb = new InlineKeyboard()
        .text('👋 Welcome Msg', 'a:texts:welcome')
        .text('📋 Help Text', 'a:texts:help')
        .row()
        .text('⬅️ Settings', 'a:settings');
      return show(ctx, '⚙️ Texts & Settings Editor\n\nChoose a text to edit:', kb);
    }

    // Generic text editor for bot_state keys
    const textKeys = {
      welcome: { key: 'custom_welcome', label: '👋 Welcome Message', parse: 'text' },
      help: { key: 'custom_help', label: '📋 Help Text', parse: 'text' },
    };

    if (textKeys[a]) {
      const cfg = textKeys[a];
      const existing = await db.getState(env.DB, 0, cfg.key);
      const current = existing ? (cfg.parse === 'json' ? JSON.stringify(JSON.parse(existing), null, 2) : existing) : 'Not set (using default)';
      await db.setState(env.DB, 0, `texts_edit_${ctx.from.id}`, cfg.key);
      const kb = new InlineKeyboard()
        .text('🔄 Reset to Default', `a:texts:reset:${a}`)
        .row()
        .text('⬅️ Back', 'a:texts');
      return show(ctx, `${cfg.label}\n\nCurrent value:\n${current}\n\nEnter new value (${cfg.parse === 'json' ? 'JSON format' : 'plain text'}):`, kb);
    }

    if (act === 'texts' && a === 'reset' && b && textKeys[b]) {
      await db.delState(env.DB, 0, textKeys[b].key);
      return showAdminSettings(ctx, `✅ ${textKeys[b].label} reset to default.`);
    }
  });

  // Last-resort handler for private text that nothing else handled (e.g. unknown commands).
  // index.js registers it AFTER all commands.
  return {
    openMainMenu: async (userId) => {
      const user = await db.getUser(env.DB, Number(userId));
      if (!user) return;
      const ctx = {
        chat: { id: Number(userId), type: 'private' },
        from: { id: Number(userId) },
        api: bot.api,
        reply: (text, extra) => bot.api.sendMessage(Number(userId), text, extra),
      };
      return showMenu(ctx, { ...user, lang: user.lang || 'en' });
    },
    fallback: async (ctx) => {
      const user = isAdmin(ctx.from.id) ? await getUser(ctx) : await gate(ctx);
      if (user) return showMenu(ctx, { ...user, lang: user.lang || 'en' });
    },
  };
}
