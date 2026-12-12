import { InlineKeyboard, InputFile } from 'grammy';
import { DateTime } from 'luxon';
import * as db from './db.js';
import * as logic from './logic.js';
import * as seats from './seats.js';
import * as ai from './ai.js';
import { t, helpText, LANGS, getDefaultRules } from './i18n.js';
import { replaceMessage } from './replace.js';
import { buildBackupSql, backupFile } from './backup.js';
import { refreshDailyStatus } from './status.js';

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

export function registerPrivate(bot, env, learning) {
  const ANNOUNCE_CHANNEL = env.ANNOUNCE_CHANNEL_ID || seats.ANNOUNCE_CHANNEL;
  const isAdmin = (id) => seats.isAdminId(env, id);

  // ---------- helpers ----------
  async function getUser(ctx) {
    const f = ctx.from;
    await db.upsertUser(env.DB, f.id, f.username || null, f.first_name || null);
    return await db.getUser(env.DB, f.id);
  }

  /** Show a screen: edit the pressed message, or send a new one that replaces the previous screen. */
  async function show(ctx, text, kb, extra = {}) {
    const opts = { ...(kb ? { reply_markup: kb } : {}), ...extra };
    if (ctx.callbackQuery) {
      try { await ctx.editMessageText(text, opts); return; }
      catch (e) { if (String(e.description || e).includes('not modified')) return; }
    }
    await replaceMessage(ctx.api, env.DB, ctx.chat.id, 'screen', () => ctx.reply(text, opts))
      .catch((err) => console.error('show failed', err));
  }

  const backKb = (lang, backTo = 'menu') => new InlineKeyboard().text(t(lang, 'b_back'), backTo);
  const withNote = (note, text) => (note ? `${note}\n\n${text}` : text);

  function showLang(ctx, withBack = false, lang = 'en', backTo = 'menu') {
    const kb = new InlineKeyboard();
    for (const [code, name] of Object.entries(LANGS)) kb.text(name, `lang:${code}`);
    if (withBack) kb.row().text(t(lang, 'b_back'), backTo);
    return show(ctx, t('en', 'pick_lang'), kb);
  }

  async function showRules(ctx, user, withAccept, note = '') {
    const kb = new InlineKeyboard();
    if (withAccept) kb.text(t(user.lang, 'rules_btn'), 'rules:ok');
    else kb.text(t(user.lang, 'b_back'), 'menu');
    // Check for custom rules first
    const customRules = await db.getCustomRules(env.DB);
    const rulesText = customRules?.[user.lang] || t(user.lang, 'rules');
    return show(ctx, withNote(note, rulesText), kb);
  }

  async function showMenu(ctx, user, note = '') {
    await Promise.all(['ai_support_', 'report_mode_', 'support_', 'report_words_'].map(prefix => db.delState(env.DB, 0, prefix + user.user_id)));
    const lang = user.lang;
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
    if (user.level) kb.text(t(lang, 'b_change'), 'chg_settings').row();
    kb.text(t(lang, 'b_back'), 'menu');
    return show(ctx, withNote(note, t(lang, 'settings_title')), kb);
  }

  async function showHelpMenu(ctx, lang) {
    const kb = new InlineKeyboard()
      .text(t(lang, 'b_faq'), 'faq').text(t(lang, 'b_ai_support'), 'ai_support').row()
      .text(t(lang, 'b_help_guide'), 'help:guide').text(t(lang, 'b_rules'), 'rules').row()
      .text(t(lang, 'b_contact_admin'), 'sup').row()
      .text(t(lang, 'b_back'), 'menu');
    return show(ctx, `${t(lang, 'b_help')}\n\n${t(lang, 'help_menu_prompt')}`, kb);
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
    if (!user.lang) { await showLang(ctx); return null; }
    if (!user.rules_ok) { await showRules(ctx, user, true); return null; }
    // Check channel membership (after rules)
    const inChannel = await checkChannelMembership(ctx, user.user_id);
    if (!inChannel) { await showChannelJoin(ctx, user); return null; }
    return user;
  }

  async function showChannelJoin(ctx, user, note = '') {
    const kb = new InlineKeyboard()
      .url(t(user.lang, 'b_join_channel'), `https://t.me/${String(env.ANNOUNCE_CHANNEL_USERNAME || seats.ANNOUNCE_CHANNEL).replace('@', '')}`)
      .row()
      .text(t(user.lang, 'b_confirm_channel'), 'channel:confirm');
    const text = note ? `${note}\n\n${t(user.lang, 'channel_join_bilingual')}` : t(user.lang, 'channel_join_bilingual');
    return show(ctx, text, kb);
  }

  const guarded = (fn) => async (ctx) => {
    await ctx.answerCallbackQuery?.().catch(() => {});
    const user = await gate(ctx);
    if (!user) return;
    return fn(ctx, user, user.lang);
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
      return showHelpMenu(ctx, lang);
    }
    const lang = u?.lang || 'de';
    await replaceMessage(ctx.api, env.DB, ctx.chat.id, 'help', () => ctx.reply(helpText(lang)));
  });

  async function infoCommand(ctx, kind) {
    if (!ctx.from) return;
    if (ctx.chat.type === 'private') {
      const user = await gate(ctx);
      if (!user) return;
      return kind === 'rules'
        ? showRules(ctx, user, false)
        : show(ctx, t(user.lang, 'faq'), backKb(user.lang));
    }
    const u = await db.getUser(env.DB, ctx.from.id);
    const lang = u?.lang || 'de';
    await dmThenNote(ctx, lang, (api) => replaceMessage(api, env.DB, ctx.from.id, 'screen',
      () => api.sendMessage(ctx.from.id, t(lang, kind), { reply_markup: backKb(lang) })));
  }
  bot.command('rules', (ctx) => infoCommand(ctx, 'rules'));
  bot.command('faq', (ctx) => infoCommand(ctx, 'faq'));


  // Translation commands
  async function handleTranslate(ctx, targetLang) {
    const lang = ctx.from?.language_code?.startsWith('de') ? 'de' : 
                 ctx.from?.language_code?.startsWith('fa') ? 'fa' : 'en';
    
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
      return ctx.reply(t(lang, 'translate_already', { lang: langLabel, translation: existing.translation.slice(0, 3900) }));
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
    
    await ctx.reply(t(lang, 'translate_working', { lang: langLabel }));
    
    try {
      const translation = await ai.translateMessage(env, sourceText, targetLangCode);
      
      // Save record
      await db.setTranslationRecord(env.DB, ctx.chat.id, sourceMsg.message_id, targetLangCode, translation);
      await db.incrementTranslationCount(env.DB, ctx.from.id);
      if (ctx.chat.type === 'group' || ctx.chat.type === 'supergroup') {
        await db.incrementGroupTranslationCount(env.DB, ctx.chat.id);
      }
      
      return ctx.reply(t(lang, 'translate_result', { lang: langLabel, translation: translation.slice(0, 3900) }));
    } catch (e) {
      console.error('Translation failed', e);
      return ctx.reply(t(lang, 'translate_failed'));
    }
  }
  
  bot.command('translate-e', (ctx) => handleTranslate(ctx, 'en'));
  bot.command('translate-f', (ctx) => handleTranslate(ctx, 'fa'));

  // ---------- onboarding ----------
  bot.chatType('private').command('start', async (ctx) => {
    const user = await getUser(ctx);
    if (!user.lang) return showLang(ctx);
    if (!user.rules_ok) return showRules(ctx, user, true);
    const inChannel = await checkChannelMembership(ctx, user.user_id);
    if (!inChannel) return showChannelJoin(ctx, user);
    return showMenu(ctx, user);
  });

  bot.callbackQuery(/^lang:(fa|en|de)$/, async (ctx) => {
    await ctx.answerCallbackQuery().catch(() => {});
    await getUser(ctx);
    const lang = ctx.match[1];
    await db.updateUser(env.DB, ctx.from.id, { lang });
    const user = await db.getUser(env.DB, ctx.from.id);
    const note = t(lang, 'lang_set');
    if (!user.rules_ok) return showRules(ctx, user, true, note);
    // Check channel membership after rules
    const inChannel = await checkChannelMembership(ctx, user.user_id);
    if (!inChannel) return showChannelJoin(ctx, user, note);
    const returnTo = await db.getState(env.DB, 0, `lang_return_${user.user_id}`);
    await db.delState(env.DB, 0, `lang_return_${user.user_id}`);
    if (returnTo === 'settings') return showSettings(ctx, user, note);
    return showMenu(ctx, user, note);
  });

  bot.callbackQuery('rules:ok', async (ctx) => {
    await ctx.answerCallbackQuery().catch(() => {});
    const user = await getUser(ctx);
    if (!user.lang) return showLang(ctx);
    await db.updateUser(env.DB, ctx.from.id, { rules_ok: 1 });
    return showMenu(ctx, { ...user, rules_ok: 1 }, t(user.lang, 'rules_accepted'));
  });

  bot.callbackQuery('channel:confirm', async (ctx) => {
    await ctx.answerCallbackQuery().catch(() => {});
    const user = await getUser(ctx);
    if (!user.lang) return showLang(ctx);
    const inChannel = await checkChannelMembership(ctx, user.user_id);
    if (!inChannel) {
      return show(ctx, t(user.lang, 'channel_not_joined_bilingual'), new InlineKeyboard()
        .url(t(user.lang, 'b_join_channel'), `https://t.me/${String(env.ANNOUNCE_CHANNEL_USERNAME || seats.ANNOUNCE_CHANNEL).replace('@', '')}`)
        .row()
        .text(t(user.lang, 'b_confirm_channel'), 'channel:confirm'));
    }
    // Channel joined, proceed to rules
    if (!user.rules_ok) return showRules(ctx, user, true);
    return showMenu(ctx, user);
  });

  bot.callbackQuery('langmenu', guarded(async (ctx, user, lang) => {
    await db.setState(env.DB, 0, `lang_return_${user.user_id}`, 'settings');
    return showLang(ctx, true, lang, 'settings');
  }));

  bot.callbackQuery('menu', guarded((ctx, user) => showMenu(ctx, user)));
  bot.callbackQuery('settings', guarded(async (ctx, user) => {
    await db.delState(env.DB, 0, `lang_return_${user.user_id}`);
    return showSettings(ctx, user);
  }));
  bot.callbackQuery('rules', guarded((ctx, user) => showRules(ctx, user, false)));
  bot.callbackQuery('faq', guarded(async (ctx, user, lang) => {
    const faq = await db.getFAQ(env.DB);
    const channelMessages = await ai.getLastChannelMessages(env);
    const kb = new InlineKeyboard()
      .text(t(lang, 'b_ai_support'), 'ai_support')
      .text(t(lang, 'b_contact_admin'), 'sup')
      .row()
      .text(t(lang, 'b_back'), 'help');
    let text = t(lang, 'faq_title') + '\n\n';
    if (faq.length) {
      faq.forEach((f, i) => { text += `${i+1}. ❓ ${f.question}\n   💡 ${f.answer}\n\n`; });
    } else {
      text += t(lang, 'faq_empty') + '\n\n';
    }
    text += t(lang, 'channel_messages_title') + '\n\n';
    if (channelMessages.length) {
      channelMessages.forEach((m, i) => { text += `${i+1}. ${m.text.slice(0, 200)}...\n\n`; });
    } else {
      text += t(lang, 'channel_messages_empty') + '\n\n';
    }
    return show(ctx, text, kb);
  }));
  bot.callbackQuery('help', guarded((ctx, user, lang) => showHelpMenu(ctx, lang)));
  bot.callbackQuery('help:guide', guarded((ctx, user, lang) =>
    show(ctx, helpText(lang), new InlineKeyboard().text(t(lang, 'b_back'), 'help'))));

  bot.callbackQuery('ai_support', guarded(async (ctx, user, lang) => {
    // Check if user is banned from Groq
    const banned = await db.isGroqBanned(env.DB, user.user_id);
    if (banned) {
      return show(ctx, t(lang, 'ai_banned'), new InlineKeyboard()
        .text(t(lang, 'b_contact_admin'), 'sup')
        .row()
        .text(t(lang, 'b_back'), 'help'));
    }
    const kb = new InlineKeyboard()
      .text(t(lang, 'b_contact_admin'), 'sup')
      .text(t(lang, 'b_clear_chat'), 'ai_support:clear')
      .row()
      .text(t(lang, 'b_back'), 'help');
    await Promise.all(['report_mode_', 'support_', 'report_words_'].map(prefix => db.delState(env.DB, 0, prefix + user.user_id)));
    // Set state to enable AI support chat mode
    await db.setState(env.DB, 0, `ai_support_${user.user_id}`, String(seats.nowSec()));
    return show(ctx, `${t(lang, 'ai_support_title')}\n\n${t(lang, 'ai_support_prompt')}`, kb);
  }));

  bot.callbackQuery('ai_support:clear', guarded(async (ctx, user, lang) => {
    await db.clearGroqChatHistory(env.DB, user.user_id);
    return show(ctx, '✅ Chat history cleared.', new InlineKeyboard()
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
    const { sql, counts, total, stamp } = await buildBackupSql(env.DB);
    const caption = `💾 Backup ${stamp.slice(0, 10)} · ${total} rows\nRestore: npx wrangler d1 execute reportbot --remote --file=<this file>`;
    await ctx.replyWithDocument(backupFile(sql, stamp), { caption });
    const detail = Object.entries(counts).filter(([, n]) => n).map(([k, n]) => `${k}: ${n}`).join(' · ');
    await ctx.reply(`✅ Backup created: ${total} rows.\n${detail || 'database is empty'}`);
  }

  bot.chatType('private').command('backup', async (ctx) => {
    if (!isAdmin(ctx.from.id)) return denyAdmin(ctx);
    return doBackup(ctx);
  });

  bot.chatType('private').command('panel', async (ctx) => {
    if (!isAdmin(ctx.from.id)) return denyAdmin(ctx);
    return showAdminMenu(ctx);
  });

  // ---------- private text: admin reply / broadcast text / support message / learning drafts ----------
  bot.chatType('private').command('aitest', async ctx => {
    if (!isAdmin(ctx.from.id)) return denyAdmin(ctx);
    await ctx.reply('Testing configured AI providers…');
    await ctx.reply('AI connection test\n\n' + (await ai.checkProviders(env)).join('\n'));
  });

  bot.chatType('private').on('message:text', async (ctx, next) => {
    const text = ctx.message.text;
    if (text.startsWith('/')) return next();   // let command handlers (registered later) run

    if (isAdmin(ctx.from.id)) {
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
            return ctx.reply(`✅ Reply sent to ${msg.first_name || msg.user_id}.`,
              { reply_markup: new InlineKeyboard().text('📥 Inbox', 'a:inb') });
          } catch {
            return ctx.reply('❌ Could not deliver (the user blocked the bot).');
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
          if (!formatted.trim()) return ctx.reply('❌ The draft cannot be empty.');
          const updated = await db.updateAnnouncementDraft(env.DB, draftId, formatted, 'manual edit');
          if (!updated) return ctx.reply('❌ Announcement draft not found.');
          return ctx.reply('✅ Draft saved. Open it again to review the saved version.',
            { reply_markup: new InlineKeyboard()
              .text('👁 Open updated draft', `a:annopen:${draftId}`)
              .text('📣 Announcement list', 'a:ann') });
        }
      }

      // 3) Broadcast to one or more selected groups. Bot API sends bypass the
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
          return ctx.reply(`📢 Group broadcast preview\n\nGroups:\n${names.map(n => `• ${n}`).join('\n')}\n\nMessage:\n\n${body}\n\nSend this message to the selected groups?`,
            { reply_markup: kb });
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
          return ctx.reply(`📢 Preview:\n\n${body}\n\nSend this to ${n} private users? Admin accounts will not receive it.`,
            { reply_markup: kb });
        }
      }

      // 4) FAQ add/edit
      const faqAdd = await db.getState(env.DB, 0, `faq_add_${ctx.from.id}`);
      if (faqAdd) {
        await db.delState(env.DB, 0, `faq_add_${ctx.from.id}`);
        if (faqAdd === 'question') {
          await db.setState(env.DB, 0, `faq_add_${ctx.from.id}`, `answer:${text.slice(0, 500)}`);
          return ctx.reply('📝 Now enter the answer:', new InlineKeyboard().text('✖️ Cancel', 'a:faq'));
        } else if (faqAdd.startsWith('answer:')) {
          const question = faqAdd.slice(7);
          await db.addFAQEntry(env.DB, question, text.slice(0, 1000), 'fa');
          return ctx.reply('✅ FAQ entry added!', { reply_markup: new InlineKeyboard().text('📋 FAQ Management', 'a:faq') });
        }
      }

      const faqEditQ = await db.getState(env.DB, 0, `faq_editq_${ctx.from.id}`);
      if (faqEditQ) {
        await db.delState(env.DB, 0, `faq_editq_${ctx.from.id}`);
        const index = Number(faqEditQ);
        await db.updateFAQEntry(env.DB, index, text.slice(0, 500), '', 'fa');
        return ctx.reply('✅ Question updated!', { reply_markup: new InlineKeyboard().text('📋 FAQ Management', 'a:faq') });
      }

      const faqEditA = await db.getState(env.DB, 0, `faq_edita_${ctx.from.id}`);
      if (faqEditA) {
        await db.delState(env.DB, 0, `faq_edita_${ctx.from.id}`);
        const index = Number(faqEditA);
        const faq = await db.getFAQ(env.DB);
        const entry = faq[index];
        await db.updateFAQEntry(env.DB, index, entry.question, text.slice(0, 1000), entry.lang);
        return ctx.reply('✅ Answer updated!', { reply_markup: new InlineKeyboard().text('📋 FAQ Management', 'a:faq') });
      }

      // 5) Group message from admin
      const grpMsg = await db.getState(env.DB, 0, `grpm_${ctx.from.id}`);
      if (grpMsg) {
        await db.delState(env.DB, 0, `grpm_${ctx.from.id}`);
        if (seats.nowSec() - Number(grpMsg) < BCAST_WINDOW) {
          const chatId = Number(grpMsg);
          try {
            await bot.api.sendMessage(chatId, text.slice(0, 3500));
            return ctx.reply('✅ Message sent to group!', { reply_markup: new InlineKeyboard().text('📤 Send to Group', 'a:grpmsg') });
          } catch (e) {
            return ctx.reply(`❌ Failed to send: ${e.message}`);
          }
        }
      }

      // 6) Rules editing
      const rulesEdit = await db.getState(env.DB, 0, `rules_edit_${ctx.from.id}`);
      if (rulesEdit) {
        await db.delState(env.DB, 0, `rules_edit_${ctx.from.id}`);
        const lang = rulesEdit;
        const customRules = await db.getCustomRules(env.DB) || {};
        customRules[lang] = text.slice(0, 5000);
        await db.setCustomRules(env.DB, customRules);
        return ctx.reply(t('en', 'rules_edit_saved', { lang }), { reply_markup: new InlineKeyboard().text('✏️ Edit Rules', 'a:rules') });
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
        return ctx.reply('✅ Saved!', { reply_markup: new InlineKeyboard().text('⚙️ Texts & Settings', 'a:texts') });
      } catch (e) {
        return ctx.reply(`❌ Invalid format: ${e.message}. Please try again.`);
      }
    }

    const user = await gate(ctx);
    if (!user) return;

    // Check for learning draft mode first
    if (await learning.handleText(ctx, user, user.lang, text)) {
      return; // handled by learning module
    }

    // Check for AI support chat mode
    const aiSupportState = await db.getState(env.DB, 0, `ai_support_${user.user_id}`);
    if (aiSupportState) {
      // Check if banned
      const banned = await db.isGroqBanned(env.DB, user.user_id);
      if (banned) {
        return show(ctx, t(user.lang, 'ai_banned'), new InlineKeyboard()
          .text(t(user.lang, 'b_contact_admin'), 'sup')
          .row()
          .text(t(user.lang, 'b_back'), 'menu'));
      }
      
      // Send typing indicator
      await ctx.reply(t(user.lang, 'ai_support_typing'));
      
      try {
        // Get FAQ, channel messages, and chat history
        const [faq, channelMessages, history] = await Promise.all([
          db.getFAQ(env.DB),
          ai.getLastChannelMessages(env),
          db.getGroqChatHistory(env.DB, user.user_id)
        ]);
        
        // Get user level for context
        const userLevel = user.level || null;
        
        // Call Groq
        const { response, provider } = await ai.groqSupportChat(env, user.lang, userLevel, user.user_id, text, faq, channelMessages, history);
        // Persist the answer the user actually receives (best-effort; logging must not block support).
        const logSupportAnswer = async (answer) => {
          try { await db.addAiSupportLog(env.DB, { user_id: user.user_id, username: user.username, first_name: user.first_name, lang: user.lang, question: text, answer, provider, created_at: seats.nowSec() }); }
          catch (logError) { console.error('AI Support audit log failed', logError?.message || logError); }
        };
        
        // Check for abuse (prompt injection, harmful content)
        const abuse = ai.detectAbuse(text, response);
        // Check for off-topic
        const offTopic = { detected: false };
        
        let shouldNotifyAdmin = false;
        let adminNote = '';
        
        if (abuse.detected) {
          await db.logGroqAbuse(env.DB, user.user_id, text, response, abuse.reason);
          shouldNotifyAdmin = true;
          const displayName = user.first_name || user.username || `User ${user.user_id}`;
          adminNote = `🚨 <b>ABUSE DETECTED</b>\nUser: <a href="tg://user?id=${Number(user.user_id)}">${escHtml(displayName)}</a> (ID <code>${Number(user.user_id)}</code>)\nReason: ${escHtml(abuse.reason)}\nUser msg: ${escHtml(text.slice(0, 200))}\nBot response: ${escHtml(response.slice(0, 200))}`;
        }
        
        if (offTopic.detected) {
          await db.logGroqAbuse(env.DB, user.user_id, text, response, 'off_topic: ' + offTopic.reason);
          shouldNotifyAdmin = true;
          const displayName = user.first_name || user.username || `User ${user.user_id}`;
          adminNote = `📋 <b>OFF-TOPIC DETECTED</b>\nUser: <a href="tg://user?id=${Number(user.user_id)}">${escHtml(displayName)}</a> (ID <code>${Number(user.user_id)}</code>)\nReason: ${escHtml(offTopic.reason)}\nUser msg: ${escHtml(text.slice(0, 200))}\nBot response: ${escHtml(response.slice(0, 200))}`;
        }
        
        if (shouldNotifyAdmin) {
          // Notify admin for decision (don't auto-ban)
          for (const adminId of seats.adminIds(env)) {
            try {
              const kb = new InlineKeyboard()
                .text('🚫 Ban from AI', `a:ai:ban:${user.user_id}`)
                .text('⚠️ Warn Only', `a:ai:warn:${user.user_id}`)
                .row()
                .text('✅ Dismiss', `a:ai:dismiss:${user.user_id}`);
              await bot.api.sendMessage(adminId, adminNote, { reply_markup: kb, parse_mode: 'HTML' });
            } catch (e) { console.error('Admin notify failed', adminId, e); }
          }
          
          // Respond to user based on detection type
          if (offTopic.detected) {
            const kb = new InlineKeyboard()
              .text(t(user.lang, 'b_contact_admin'), 'sup')
              .text(t(user.lang, 'b_ai_support'), 'ai_support')
              .row()
              .text(t(user.lang, 'b_back'), 'menu');
            const userAnswer = '🤔 این سوال خارج از حوزه ربات و یادگیری آلمانی به نظر می‌رسد.\n' +
              'من فقط در مورد: گزارش‌نویسی، کویزها، تم‌ها، واژگان، سطوح، صف، دعوت‌ها، استریک، قوانین، و آموزش آلمانی می‌توانم کمک کنم.\n\n' +
              'اگر سوالی در این موارد داری، با کمال میل پاسخ می‌دهم! 😊\n\n' +
              'یا می‌توانی مستقیماً با ادمین تماس بگیری.';
            await logSupportAnswer(userAnswer);
            return show(ctx, userAnswer, kb);
          }
          
          if (abuse.detected) {
            const kb = new InlineKeyboard()
              .text(t(user.lang, 'b_contact_admin'), 'sup')
              .row()
              .text(t(user.lang, 'b_back'), 'menu');
            const userAnswer = '⚠️ پیام شما حاوی محتوایی است که با سیاست‌های استفاده همخوانی ندارد.\n' +
              'ادمین اطلاع یافت و تصمیم می‌گیرد.\n\n' +
              'می‌توانی در صورت نیاز با ادمین تماس بگیری.';
            await logSupportAnswer(userAnswer);
            return show(ctx, userAnswer, kb);
          }
        }
        
        // Save the normal AI answer to the downloadable audit log and conversation history.
        await logSupportAnswer(response);
        await db.addGroqChatMessage(env.DB, user.user_id, 'user', text);
        await db.addGroqChatMessage(env.DB, user.user_id, 'assistant', response);
        
        // Show response with AI support keyboard
        const kb = new InlineKeyboard()
          .text(t(user.lang, 'b_contact_admin'), 'sup')
          .text(t(user.lang, 'b_clear_chat'), 'ai_support:clear')
          .row()
          .text(t(user.lang, 'b_back'), 'menu');
        
        // Set state to continue chat
        await db.setState(env.DB, 0, `ai_support_${user.user_id}`, String(seats.nowSec()));
        
        return show(ctx, response, kb);
      } catch (e) {
        console.error('AI support chat failed', e);
        const kb = new InlineKeyboard()
          .text(t(user.lang, 'b_contact_admin'), 'sup')
          .text(t(user.lang, 'b_clear_chat'), 'ai_support:clear')
          .row()
          .text(t(user.lang, 'b_back'), 'menu');
        return show(ctx, t(user.lang, 'ai_support_error'), kb);
      }
    }

    const since = Number(await db.getState(env.DB, 0, `support_${user.user_id}`) || 0);
    if (since && seats.nowSec() - since < SUPPORT_WINDOW) {
      return deliverSupport(ctx, user, user.lang, text);
    }
    return showMenu(ctx, user);
  });

  // ======================= ADMIN PANEL (English) =======================
  async function showAdminMenu(ctx, note = '') {
    const open = await db.countOpenSupport(env.DB);
    const dictPending = await db.countPendingDictionary(env.DB);
    const wordBatches = await db.countPendingReportWordBatches(env.DB);
    const quizLimit = await db.getQuizDailyLimit(env.DB);
    const kb = new InlineKeyboard()
      .text(`📥 Inbox (${open})`, 'a:inb').text('📢 Broadcast', 'a:bc').row()
      .text('📊 Summary', 'a:sum').text('👥 Groups', 'a:grp').row()
      .text('✏️ Character limit', 'a:lim').text('🟡 Excuse member', 'a:exc').row()
      .text('⚠️ Missed-day limit', 'a:miss').text('🔁 Refresh queues', 'a:ref').row()
      .text(`📚 Dictionary (${dictPending})`, 'a:dict').text(`🎯 Quiz limit: ${quizLimit}`, 'a:quiz').row()
      .text(`📥 Words suggested (${wordBatches})`, 'a:words').row()
      .text('📣 Announcements', 'a:ann').text('📋 FAQ/AI Logs', 'a:faq').row()
      .text('🧪 AI connection test', 'a:aitest').text('📚 Vocabulary', 'a:vocab').row()
      .text('✏️ Edit Rules', 'a:rules').text('⚙️ Texts & Settings', 'a:texts').row()
      .text('💾 Backup', 'a:bk').row()
      .text('⬅️ Back', 'menu');
    return show(ctx, withNote(note, '🛠 Admin panel'), kb);
  }

  const aBack = () => new InlineKeyboard().text('⬅️ Admin panel', 'a:menu');
  const gTitle = (g) => `${levelLabel(g.level)} – ${g.title || g.chat_id}`;

  const ANNOUNCEMENT_SOURCES = [
    {
      slug: 'intro',
      title: '🎉 Intro Message',
      source: 'اولین پیام کانال است. کانال برای اطلاع‌رسانی آپدیت‌های ربات، نکات یادگیری آلمانی، تم‌ها و چالش‌های روزانه است. کاربران برای شروع ربات در گفت‌وگوی خصوصی /start را بزنند، زبان و سطح خود را انتخاب کنند و قوانین را بپذیرند. لحن دوستانه و خوشامدگویی.',
      fallback: '<b>سلام دوست من! 👋</b>\n\nبه کانال استراوژه خوش اومدی! اینجا قراره از تازه‌ترین قابلیت‌های ربات، نکته‌های یادگیری آلمانی و تم‌ها و چالش‌های روزانه باخبر بشی.\n\nبرای شروع، وارد گفت‌وگوی خصوصی ربات شو و دستور /start رو بزن؛ زبان و سطح خودت رو انتخاب کن تا همراه هم آلمانی رو تمرین کنیم.\n\nبا هم پیش می‌ریم! 💚\n<b>استاد استراوژه</b>',
    },
    {
      slug: 'changelog-v1',
      title: '📋 Changelog v1.1–1.8',
      source: 'خلاصه دقیق تغییرات README در نسخه‌های ۱.۱ تا ۱.۸: v1.1 زمان‌بندی گزارش روزانه تهران، اصلاح هش گزارش و #Bericht، ثبت اعضا و پاسخ به تلاش‌های گزارش؛ v1.2 گروه‌های سطح A2/B1/B2-C1 با ظرفیت ۱۰، صف، لینک دعوت شخصی یک‌ساعته، حذف ورود بدون دعوت، آنبوردینگ، تغییر سطح هفتگی، پنل ادمین، استریک، لیدربورد، یادآوری، فیلتر فارسی و حذف پیام‌های ورود/خروج؛ v1.3 هشدار و حذف به‌دلیل غیبت و گروه exclusive؛ v1.4 کول‌داون یک‌هفته‌ای؛ v1.5 کش اطلاعات ربات، نوشتن گروهی دیتابیس، اجرای موازی و Smart Placement؛ v1.6 صندوق پشتیبانی و خلاصه مدیریتی؛ v1.7 اصلاح وبهوک و دستورات، ساخت خودکار اسکیمای دیتابیس، تأیید عملیات، خروج از صف، وضعیت، broadcast و backup؛ v1.8 هش یونیکد، مدیریت گزارش تکراری روزانه، اعضای restricted، پر کردن چند گروه، قفل دیتابیس، اصلاح دعوت منقضی، بررسی گزارش روز قبل، تقسیم پیام‌های طولانی، webhook secret و API_ROOT.',
      fallback: '<b>📋 مسیر پیشرفت استراوژه | نسخه‌های ۱.۱ تا ۱.۸</b>\n\n<b>v1.1</b> 🛠 زمان‌بندی تهران، اصلاح ثبت گزارش‌ها و پاسخ‌گویی به تلاش‌های ارسال گزارش.\n\n<b>v1.2</b> 🚀 گروه‌های سطح‌بندی‌شده، ظرفیت ۱۰ نفر، صف انتظار، لینک دعوت شخصی، آنبوردینگ، استریک، لیدربورد و یادآوری‌ها.\n\n<b>v1.3</b> ⚙️ هشدار و مدیریت غیبت و پشتیبانی از گروه‌های خصوصی Exclusive.\n\n<b>v1.4</b> 🔒 کول‌داون یک‌هفته‌ای پس از حذف به‌دلیل غیبت.\n\n<b>v1.5</b> 🧩 بهینه‌سازی سرعت با کش، عملیات گروهی دیتابیس و Smart Placement.\n\n<b>v1.6</b> 📬 صندوق پشتیبانی و بهبود قوانین گزارش‌نویسی.\n\n<b>v1.7</b> 📣 بهبود وبهوک، منوها، پیام‌های مدیریتی، broadcast و backup.\n\n<b>v1.8</b> 🛡 اصلاح هش یونیکد، مدیریت گزارش‌های تکراری، عضویت‌ها، دعوت‌ها و پایداری سیستم.',
    },
    {
      slug: 'v2-intro',
      title: '🚀 v2 & v2.1 Intro',
      source: 'ویژگی‌های نسخه ۲ و ۲.۱ طبق README: گردش‌کار گزارش با هوش مصنوعی در چت خصوصی (پیش‌نویس، بازنویسی، پیش‌نمایش، اصلاح و تأیید قبل از ارسال به گروه)، توضیحات خطاها و واژگان، کویز چهارگزینه‌ای واژگان، تم روزانه با ۱۰ امتیاز بونس، زنجیره چند ارائه‌دهنده هوش مصنوعی، دستور /dictionary برای پیشنهاد واژه با تأیید ادمین، FAQ و AI support و تاریخچه چت، قوانین قابل ویرایش و ذخیره امن‌تر داده‌ها. از ادعاهای اضافه خودداری کن.',
      fallback: '<b>🚀 معرفی نسخه ۲ و ۲.۱ استراوژه</b>\n\nاز این نسخه، نوشتن گزارش روزانه هوشمندتر شده! ✨\n\n• پیش‌نویس گزارش رو در چت خصوصی می‌فرستی، بازنویسی هوش مصنوعی رو می‌بینی، ویرایش می‌کنی و فقط بعد از تأیید خودت در گروه منتشر می‌شه.\n• توضیح اشتباهات و پیشنهاد واژگان برای یادگیری بهتر.\n• کویزهای چهارگزینه‌ای واژگان.\n• تم‌های روزانه با ۱۰ امتیاز بونس برای گزارش مرتبط.\n• پیشنهاد واژه با /dictionary و تأیید ادمین.\n• FAQ و پشتیبانی هوشمند برای راهنمایی کاربران.\n\nهدف نسخه ۲ اینه که تمرین آلمانی ساده‌تر و یادگیری مؤثرتر بشه. 💚',
    },
    {
      slug: 'v2.3',
      title: '✨ Changelog v2.3',
      source: 'تغییرات همین گفت‌وگو تا v2.3: اصلاح اتصال و failover ارائه‌دهندگان AI، اصلاح مدل‌ها و احراز هویت و تشخیص اتصال با /aitest؛ /aitest حالا ارائه‌دهندگان سالم را اول با تیک و موارد ناموفق را پایین با ضربدر نشان می‌دهد؛ حذف دکمه AI Prompt؛ انتقال FAQ و AI Support به بخش Help؛ بازطراحی کامل اعلان‌های کانال به شکل پیش‌نویس‌های قابل مشاهده، ویرایش و تأیید قبل از انتشار، نگهداری ۱۰ مورد آخر و قالب HTML سازگار با تلگرام؛ broadcast همگانی بدون ارسال به ادمین آغازکننده؛ broadcast به یک یا چند گروه انتخابی بدون محدودیت فارسی؛ اطلاع‌رسانی خودکار پس از هر نسخه Deploy به زبان کاربر و درخواست ارسال /start برای بارگذاری تغییرات در چت خصوصی.',
      fallback: '<b>✨ استراوژه | تغییرات نسخه ۲.۳</b>\n\nدر نسخه ۲.۳ تمرکز ما روی تجربه بهتر کاربران و مدیریت ساده‌تر ربات بوده: 💚\n\n<b>🤖 هوش مصنوعی</b>\n• بهبود اتصال ارائه‌دهندگان، مدیریت خطا و جابه‌جایی خودکار بین سرویس‌ها.\n• ارتقای عیب‌یابی با دستور /aitest؛ سرویس‌های سالم ابتدا با ✅ و سرویس‌های ناموفق در انتها با ❌ نمایش داده می‌شوند.\n\n<b>🧭 منو و راهنما</b>\n• انتقال FAQ و پشتیبانی هوشمند به بخش Help.\n• حذف دکمه AI Prompt از منوی اصلی.\n\n<b>📣 اطلاعیه‌ها</b>\n• مدیریت پیش‌نویس‌ها، مشاهده، ویرایش و انتشار فقط پس از تأیید ادمین.\n• نگهداری ۱۰ اطلاعیه آخر و قالب‌بندی HTML مخصوص تلگرام.\n\n<b>📢 ارسال پیام</b>\n• ارسال همگانی بدون ارسال پیام به ادمین آغازکننده.\n• انتخاب یک یا چند گروه برای ارسال پیام؛ متن فارسی نیز مجاز است.\n\n<b>🔄 به‌روزرسانی ربات</b>\n• پس از انتشار نسخه جدید، پیام اطلاع‌رسانی متناسب با زبان هر کاربر ارسال می‌شود. برای اعمال تغییرات در چت خصوصی، کافی است /start را بزنید.',
    },
  ];

  async function ensureAnnouncementDrafts() {
    await db.recoverStaleAnnouncementPosts(env.DB);
    // The old one-click test announcements were deleted from the channel by
    // the admin; clear their cached FAQ context once so they are not shown as live updates.
    const migrated = await db.getState(env.DB, 0, 'announcement_manager_v23_initialized');
    if (!migrated) {
      await db.delState(env.DB, 0, 'channel_messages');
      await db.setState(env.DB, 0, 'announcement_manager_v23_initialized', '1');
    }
    const current = await db.listAnnouncementDrafts(env.DB, 10);
    const known = new Set(current.map(x => x.slug));
    const missing = ANNOUNCEMENT_SOURCES.filter(x => !known.has(x.slug));
    if (missing.length) {
      let generated = null;
      try {
        generated = await ai.generateAnnouncementDrafts(env, missing.map(({ slug, title, source }) => ({ slug, title, source })));
      } catch (e) {
        console.error('Announcement AI draft generation failed; using editable source templates:', e?.message || e);
      }
      const generatedBySlug = new Map((generated?.drafts || []).map(x => [x.slug, x.text]));
      for (let i = 0; i < missing.length; i++) {
        const seed = missing[i];
        await db.createAnnouncementDraft(env.DB, {
          slug: seed.slug,
          title: seed.title,
          text: generatedBySlug.get(seed.slug) || ai.toTelegramHtml(seed.fallback),
          provider: generated?.provider || 'template',
          created_at: Date.now() + i,
          updated_at: Date.now() + i,
        });
      }
    }
    return db.listAnnouncementDrafts(env.DB, 10);
  }

  async function showAnnouncementList(ctx, note = '') {
    const drafts = await ensureAnnouncementDrafts();
    const kb = new InlineKeyboard();
    for (const draft of drafts) {
      const status = draft.status === 'posted' ? '📤' : draft.status === 'posting' ? '⏳' : '📝';
      kb.text(`${status} ${draft.title}`.slice(0, 60), `a:annopen:${draft.id}`).row();
    }
    kb.text('⬅️ Admin panel', 'a:menu');
    const text = `📣 Announcement drafts\n\nShowing the latest ${drafts.length} of 10 announcements.\nChoose a draft to preview, edit or publish.\n\n${note}`;
    return show(ctx, text.trim(), kb);
  }

  async function showAnnouncementDraft(ctx, draft, note = '') {
    if (!draft) return showAnnouncementList(ctx, 'Draft not found.');
    const status = draft.status === 'posted' ? '📤 Published' : draft.status === 'posting' ? '⏳ Publishing' : '📝 Draft';
    const kb = new InlineKeyboard();
    if (draft.status !== 'posting') {
      kb.text('✏️ Edit draft', `a:annedit:${draft.id}`)
        .text(draft.channel_message_id ? '♻️ Update channel post' : '📤 Post', `a:annpost:${draft.id}`).row();
    }
    if (draft.status === 'posting') {
      kb.text('🔄 Refresh status', `a:annopen:${draft.id}`).row();
    }
    kb.text('⬅️ Announcement list', 'a:ann');
    const provider = draft.provider ? `\n\n<i>Prepared by: ${escHtml(draft.provider)}</i>` : '';
    const body = `<b>${escHtml(draft.title)}</b> · <i>${status}</i>\n\n${draft.text}${provider}${note ? `\n\n${escHtml(note)}` : ''}`;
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
    if (act === 'aitest') {
      await ctx.reply('Testing configured AI providers…');
      return show(ctx, 'AI connection test\n\n' + (await ai.checkProviders(env)).join('\n'), aBack());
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
      return showBroadcastMenu(ctx, '✖️ Broadcast cancelled.');
    }

    if (act === 'bcy') {
      const draft = await db.getState(env.DB, 0, `bcdraft_${ctx.from.id}`);
      if (!draft) return showBroadcastMenu(ctx, '❌ Nothing to send (the draft expired).');
      await db.delState(env.DB, 0, `bcdraft_${ctx.from.id}`);
      const n = await db.countUsers(env.DB, seats.adminIds(env));
      if (!n) return showBroadcastMenu(ctx, 'No eligible private users found. Admin accounts are excluded.');
      const id = await db.createBroadcast(env.DB, draft, ctx.from.id, n);
      return showAdminMenu(ctx,
        `✅ Broadcast #${id} queued for ${n} users.\nAdmin accounts are excluded. Delivery: about 35 users per minute.`);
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
      return showBroadcastMenu(ctx, '✖️ Group broadcast cancelled.');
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
      return showAdminMenu(ctx, `✅ Group broadcast #${id} queued for ${chatIds.length} group(s). Persian/Arabic text is allowed.`);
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
      kb.text('⬅️ Admin panel', 'a:menu');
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

    if (act === 'sum') return show(ctx, await seats.buildSummary(bot, env), aBack());

    if (act === 'grp') {
      const groups = await db.getAllLevelGroups(env.DB);
      const text = groups.length
        ? groups.map((g) => `• ${gTitle(g)}\n  id ${g.chat_id} · ${g.level === seats.EXCL ? 'no seat limit' : 'max ' + g.capacity}`).join('\n')
        : 'No level groups yet.\nAdd the bot as admin to a group and send /addgroup there.';
      return show(ctx, text, aBack());
    }

    if (act === 'ref') {
      await seats.expireInvites(bot, env);
      for (const l of Object.keys(LEVELS)) await seats.fillSeats(bot, env, l);
      return showAdminMenu(ctx, '✅ Links expired and seats refilled.');
    }

    // ---- missed-day limit ----
    if (act === 'miss') {
      const groups = (await db.getAllLevelGroups(env.DB)).filter((g) => g.level !== seats.EXCL);
      if (!groups.length) return show(ctx, 'No level groups yet.', aBack());
      const kb = new InlineKeyboard();
      for (const g of groups) kb.text(gTitle(g).slice(0, 40), `a:mg:${g.chat_id}`).row();
      kb.text('⬅️ Admin panel', 'a:menu');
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
      kb.text('⬅️ Admin panel', 'a:menu');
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
      return show(ctx, `🟡 Excused <a href="tg://user?id=${Number(b)}">${escHtml(excusedName)}</a> (ID <code>${Number(b)}</code>) for ${date}. ✅`, new InlineKeyboard().text('⬅️ Admin panel', 'a:menu'), { parse_mode: 'HTML' });
    }

    // ---- dictionary moderation ----
    if (act === 'dict') {
      const page = Number(a) || 0;
      const PAGE = 6;
      const suggestions = await db.getPendingDictionary(env.DB, PAGE, page * PAGE);
      const total = await db.countPendingDictionary(env.DB);
      const kb = new InlineKeyboard();
      for (const s of suggestions) {
        // Show German meaning in preview (primary language for learning)
        const preview = `${s.word} = ${s.meaning_de}`.slice(0, 40);
        kb.text(`#${s.id} ${preview}`, `a:dv:${s.id}`).row();
      }
      if (page > 0) kb.text('◀️', `a:dict:${page - 1}`);
      if ((page + 1) * PAGE < total) kb.text('▶️', `a:dict:${page + 1}`);
      kb.row().text('⬅️ Admin panel', 'a:menu');
      return show(ctx, suggestions.length ? '📚 Pending dictionary suggestions:' : '📚 No pending suggestions.', kb);
    }

    if (act === 'dv') {
      const s = await db.getDictionarySuggestion(env.DB, Number(a));
      if (!s) return show(ctx, '❌ Not found.', new InlineKeyboard().text('📚 Dictionary', 'a:dict'));
      // Fetch user details for display
      const suggester = await db.getUser(env.DB, s.user_id);
      const suggesterName = suggester ? (suggester.first_name || suggester.username || `User ${s.user_id}`) : `User ${s.user_id}`;
      const suggesterHtml = `<a href="tg://user?id=${Number(s.user_id)}">${escHtml(suggesterName)}</a> (ID <code>${Number(s.user_id)}</code>)`;
      const kb = new InlineKeyboard()
        .text('✅ Approve', `a:dy:${s.id}`).text('❌ Reject', `a:dx:${s.id}`).row()
        .text('⬅️ Back', 'a:dict');
      return show(ctx, `📚 Suggestion #${s.id}\n\n<b>Word:</b> ${escHtml(s.word)}\n<b>🇮🇷 Persian:</b> ${escHtml(s.meaning_fa)}\n<b>🇬🇧 English:</b> ${escHtml(s.meaning_en)}\n<b>🇩🇪 German:</b> ${escHtml(s.meaning_de)}\n<b>Suggested by:</b> ${escHtml(suggesterName)} (ID ${s.user_id})\n<b>Date:</b> ${new Date(s.created_at * 1000).toISOString().slice(0, 19).replace('T', ' ')}`, kb, { parse_mode: 'HTML' });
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
        .text('⬅️ Admin panel', 'a:menu');
      return show(ctx, `🎯 Daily quiz limit per user: ${cur}`, kb);
    }

    if (act === 'ql') {
      const val = Math.max(0, Math.min(10, Number(a)));
      await db.setQuizDailyLimit(env.DB, val);
      const kb = new InlineKeyboard()
        .text('−1', `a:ql:${Math.max(0, val - 1)}`).text('+1', `a:ql:${val + 1}`).row()
        .text('⬅️ Admin panel', 'a:menu');
      return show(ctx, `✅ Quiz daily limit set to ${val}.`, kb);
    }

    // ---- announcement draft manager ----
    if (act === 'ann' && !a) {
      return showAnnouncementList(ctx);
    }

    if (act === 'annopen') {
      const draft = await db.getAnnouncementDraft(env.DB, Number(a));
      return showAnnouncementDraft(ctx, draft);
    }

    if (act === 'anneditcancel') {
      await db.delState(env.DB, 0, `ann_edit_${ctx.from.id}`);
      return showAnnouncementDraft(ctx, await db.getAnnouncementDraft(env.DB, Number(a)));
    }

    if (act === 'annedit') {
      const draft = await db.getAnnouncementDraft(env.DB, Number(a));
      if (!draft) return showAnnouncementList(ctx, 'Draft not found.');
      await db.setState(env.DB, 0, `ann_edit_${ctx.from.id}`, `${draft.id}:${seats.nowSec()}`);
      return show(ctx,
        `✏️ Editing: ${draft.title}\n\nSend the complete replacement message now. You may use Telegram HTML (<b>, <i>, <code>, <a href="https://…">) or Markdown (**bold**, *italic*). It will be converted to Telegram HTML and saved as the new draft.`,
        new InlineKeyboard().text('✖️ Cancel', `a:anneditcancel:${draft.id}`));
    }

    if (act === 'annpost' || act === 'annnewpost') {
      const draftId = Number(a);
      const draft = await db.getAnnouncementDraft(env.DB, draftId);
      if (!draft) return showAnnouncementList(ctx, 'Draft not found.');
      const locked = await db.markAnnouncementPosting(env.DB, draftId);
      if (!locked) return showAnnouncementDraft(ctx, await db.getAnnouncementDraft(env.DB, draftId), 'This announcement is already being published. Refresh in a moment.');
      try {
        let messageId;
        if (act === 'annpost' && draft.channel_message_id) {
          const html = ai.toTelegramHtml(draft.text);
          await bot.api.editMessageText(ANNOUNCE_CHANNEL, draft.channel_message_id, html, {
            parse_mode: 'HTML',
            disable_web_page_preview: true,
          });
          messageId = draft.channel_message_id;
          await ai.updateStoredChannelMessage(env, messageId, html);
        } else {
          const posted = await ai.postToChannel(bot, env, draft.text);
          messageId = posted.message_id;
        }
        const updated = await db.markAnnouncementPosted(env.DB, draftId, messageId);
        return showAnnouncementDraft(ctx, updated, '✅ Published successfully.');
      } catch (e) {
        await db.restoreAnnouncementDraft(env.DB, draftId);
        const kb = new InlineKeyboard()
          .text('📤 Post as a new message', `a:annnewpost:${draftId}`).row()
          .text('⬅️ Announcement list', 'a:ann');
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
        words.map((w, i) => `${i + 1}. <b>${escHtml(w.word)}</b>\n   🇮🇷 ${escHtml(w.fa)}\n   🇬🇧 ${escHtml(w.en)}\n   🇩🇪 ${escHtml(w.de)}\n   <i>${escHtml(w.context || '')}</i>`).join('\n\n');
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
        return show(ctx, `✅ Approved ${words.length} word(s) from ${batch.first_name || batch.username || batch.user_id}. They are now available for vocabulary quizzes.`, new InlineKeyboard().text('📥 Word suggestions', 'a:words'));
      }
      await db.setReportWordBatchStatus(env.DB, batch.id, 'rejected', ctx.from.id, seats.nowSec());
      return show(ctx, `❌ Word suggestions from ${batch.first_name || batch.username || batch.user_id} rejected.`, new InlineKeyboard().text('📥 Word suggestions', 'a:words'));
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
      kb.text('📥 Download AI Q&A Logs', 'a:faq:download').row();
      kb.text('🚫 Banned Users', 'a:faq:banned').row();
      kb.text('⬅️ Admin panel', 'a:menu');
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
      if (!entry) return showAdminMenu(ctx, 'FAQ entry not found.');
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
      return showAdminMenu(ctx, '✅ FAQ entry deleted.');
    }

    if (act === 'faq' && a === 'download') {
      const logs = await db.getAiSupportLogs(env.DB, 10000);
      if (!logs.length) return show(ctx, 'No AI Support questions have been logged yet.', new InlineKeyboard().text('⬅️ Back', 'a:faq'));
      const columns = ['id', 'created_at_utc', 'user_id', 'name', 'username', 'language', 'provider', 'question', 'answer'];
      const csvCell = value => `"${String(value ?? '').replace(/"/g, '""')}"`;
      const encoder = new TextEncoder();
      let selected = logs.slice(0, 10000);
      let bytes;
      do {
        const rows = selected.slice().reverse().map(row => [
          row.id, new Date(Number(row.created_at) * 1000).toISOString(), row.user_id,
          row.first_name || row.username || `User ${row.user_id}`, row.username || '', row.lang,
          row.provider || '', row.question, row.answer,
        ]);
        const csv = '\uFEFF' + [columns, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n');
        bytes = encoder.encode(csv);
        if (bytes.byteLength <= 45 * 1024 * 1024 || selected.length <= 1) break;
        selected = selected.slice(0, Math.max(1, Math.floor(selected.length / 2)));
      } while (true);
      if (bytes.byteLength > 45 * 1024 * 1024) return show(ctx, 'The export is too large to send as one Telegram file. Please export again after reducing the log size.', new InlineKeyboard().text('⬅️ Back', 'a:faq'));
      const file = new InputFile(bytes, `reportbot-ai-support-logs-${new Date().toISOString().slice(0, 10)}.csv`);
      await ctx.replyWithDocument(file, { caption: `📥 AI Support Q&A log · ${selected.length} latest records. Includes user names, IDs, language, provider, questions and answers.` });
      return show(ctx, '✅ AI Support log exported as CSV.', new InlineKeyboard().text('⬅️ FAQ / AI Logs', 'a:faq'));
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
        .text('⬅️ Admin panel', 'a:menu');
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
        kb.text(`🇩🇪 ${s.german} → 🇮🇷 ${s.meaning_fa}`, `a:vocab:view:${s.id}`).row();
      }
      kb.text('⬅️ Back', 'a:vocab');
      let text = `📚 <b>${level} suggestions:</b>\n\n`;
      if (filtered.length) {
        for (const [i, s] of filtered.entries()) {
          const suggester = await db.getUser(env.DB, s.user_id);
          const name = suggester?.first_name || suggester?.username || `User ${s.user_id}`;
          const mention = `<a href="tg://user?id=${Number(s.user_id)}">${escHtml(name)}</a> (ID <code>${Number(s.user_id)}</code>)`;
          text += `${i+1}. <b>${escHtml(s.german)}</b> → 🇮🇷 ${escHtml(s.meaning_fa)} | 🇬🇧 ${escHtml(s.meaning_en)} | 🇩🇪 ${escHtml(s.meaning_de)}\n`;
          text += `   <i>Context: ${escHtml(s.context)}</i>\n`;
          text += `   <i>From: ${mention}</i>\n\n`;
        }
      } else {
        text += t('en', 'vocab_empty');
      }
      return show(ctx, text, kb, { parse_mode: 'HTML' });
    }

    if (act === 'vocab' && a === 'view') {
      const suggestion = await db.getVocabSuggestionById(env.DB, b);
      if (!suggestion) return showAdminMenu(ctx, 'Suggestion not found.');
      const kb = new InlineKeyboard()
        .text(t('en', 'b_approve'), `a:vocab:approve:${suggestion.id}`)
        .text(t('en', 'b_reject'), `a:vocab:reject:${suggestion.id}`)
        .row()
        .text('⬅️ Back', `a:vocab:level:${suggestion.level}`);
      const suggester = await db.getUser(env.DB, suggestion.user_id);
      const suggesterName = suggester?.first_name || suggester?.username || `User ${suggestion.user_id}`;
      const suggesterHtml = `<a href="tg://user?id=${Number(suggestion.user_id)}">${escHtml(suggesterName)}</a> (ID <code>${Number(suggestion.user_id)}</code>)`;
      const text = `📚 <b>Vocabulary Suggestion</b>\n\n` +
        `<b>${t('en', 'vocab_word')}:</b> ${escHtml(suggestion.german)}\n` +
        `<b>${t('en', 'vocab_meaning_fa')}:</b> ${escHtml(suggestion.meaning_fa)}\n` +
        `<b>${t('en', 'vocab_meaning_en')}:</b> ${escHtml(suggestion.meaning_en)}\n` +
        `<b>${t('en', 'vocab_meaning_de')}:</b> ${escHtml(suggestion.meaning_de)}\n` +
        `<b>${t('en', 'vocab_context')}:</b> ${escHtml(suggestion.context)}\n` +
        `<b>${t('en', 'vocab_user')}:</b> ${suggesterHtml}\n` +
        `<b>Level:</b> ${escHtml(suggestion.level)}\n`;
      return show(ctx, text, kb, { parse_mode: 'HTML' });
    }

    if (act === 'vocab' && a === 'approve') {
      await db.approveVocabSuggestion(env.DB, b);
      return showAdminMenu(ctx, t('en', 'vocab_approved'));
    }

    if (act === 'vocab' && a === 'reject') {
      await db.rejectVocabSuggestion(env.DB, b);
      return showAdminMenu(ctx, t('en', 'vocab_rejected'));
    }

    if (act === 'vocab' && a === 'approved') {
      const approved = await db.getApprovedVocabSuggestions(env.DB);
      const kb = new InlineKeyboard().text('⬅️ Back', 'a:vocab');
      let text = t('en', 'vocab_approved_title') + '\n\n';
      if (approved.length) {
        approved.slice(0, 20).forEach((s, i) => {
          text += `${i+1}. <b>${s.german}</b> → 🇮🇷 ${s.meaning_fa} | 🇬🇧 ${s.meaning_en} | 🇩🇪 ${s.meaning_de}\n`;
        });
        if (approved.length > 20) text += `\n... and ${approved.length - 20} more`;
      } else {
        text += 'No approved vocabulary yet.';
      }
      return show(ctx, text, kb, { parse_mode: 'HTML' });
    }

    // ---- Rules Editing ----
    if (act === 'rules' && !a) {
      const customRules = await db.getCustomRules(env.DB);
      const kb = new InlineKeyboard()
        .text(t('en', 'b_edit_rules'), 'a:rules:edit:fa')
        .text(t('en', 'b_edit_rules') + ' (DE)', 'a:rules:edit:de')
        .row()
        .text(t('en', 'b_reset_rules'), 'a:rules:reset')
        .row()
        .text('⬅️ Admin panel', 'a:menu');
      let text = '✏️ Rules Editor\n\n';
      if (customRules) {
        text += 'Custom rules are set. ';
      } else {
        text += 'Using default rules. ';
      }
      text += '\n\nChoose an action:';
      return show(ctx, text, kb);
    }

    if (act === 'rules' && a === 'edit') {
      const lang = b;
      const customRules = await db.getCustomRules(env.DB);
      const current = customRules?.[lang] || getDefaultRules(lang);
      await db.setState(env.DB, 0, `rules_edit_${ctx.from.id}`, lang);
      return show(ctx, `${t('en', 'rules_current', { lang })} \n\n${current}\n\n${t('en', 'rules_edit_prompt', { lang })}`, new InlineKeyboard().text('✖️ Cancel', 'a:rules'));
    }

    if (act === 'rules' && a === 'reset' && b !== 'confirm') {
      const kb = new InlineKeyboard()
        .text('✅ Yes, Reset', 'a:rules:reset:confirm')
        .text('✖️ Cancel', 'a:rules')
        .row();
      return show(ctx, t('en', 'rules_reset_confirm'), kb);
    }

    if (act === 'rules' && a === 'reset' && b === 'confirm') {
      await db.resetCustomRules(env.DB);
      return showAdminMenu(ctx, t('en', 'rules_reset_done'));
    }

    // ---- Texts & Settings Editor ----
    // Specific handlers first (more specific conditions before generic)
    if (act === 'texts' && a === 'rules') {
      return show(ctx, 'Redirecting to Rules Editor...', new InlineKeyboard().text('⬅️ Back', 'a:texts'));
    }

    if (act === 'texts' && a === 'faq') {
      return show(ctx, 'Redirecting to FAQ Management...', new InlineKeyboard().text('⬅️ Back', 'a:texts'));
    }

    if (act === 'texts' && !a) {
      const kb = new InlineKeyboard()
        .text('📜 Rules', 'a:texts:rules')
        .text('❓ FAQ', 'a:texts:faq')
        .row()
        .text('👋 Welcome Msg', 'a:texts:welcome')
        .text('📋 Help Text', 'a:texts:help')
        .row()
        .text('⬅️ Admin panel', 'a:menu');
      return show(ctx, '⚙️ Texts & Settings Editor\n\nChoose a text to edit:', kb);
    }

    if (act === 'texts' && a === 'rules') {
      return show(ctx, 'Redirecting to Rules Editor...', new InlineKeyboard().text('⬅️ Back', 'a:texts'));
    }

    if (act === 'texts' && a === 'faq') {
      return show(ctx, 'Redirecting to FAQ Management...', new InlineKeyboard().text('⬅️ Back', 'a:texts'));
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
      return showAdminMenu(ctx, `✅ ${textKeys[b].label} reset to default.`);
    }
  });

  // Last-resort handler for private text that nothing else handled (e.g. unknown commands).
  // index.js registers it AFTER all commands.
  return {
    fallback: async (ctx) => {
      const user = await gate(ctx);
      if (user) return showMenu(ctx, user);
    },
  };
}
