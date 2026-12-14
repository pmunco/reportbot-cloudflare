import { registerTestReset } from './test-reset.js';
import { registerLocks } from './locks.js';
import { admit, allowedActivity, finishDepartures } from './admission.js';
import { syncMenu, menuPath, handleMenu } from './menu.js';
import { registerThemeCommands } from './themes.js';
import { Bot, InlineKeyboard } from 'grammy';
import { DateTime } from 'luxon';
import * as db from './db.js';
import * as logic from './logic.js';
import * as seats from './seats.js';
import { registerPrivate } from './private.js';
import { registerLearning, postDailyThemes, closeDueReportComprehensionQuizzes } from './learning.js';
import { replaceMessage } from './replace.js';
import { refreshDailyStatus, postDailyReports } from './status.js';
import { ensureSchema } from './schema.js';
import { cleanupChatMessages, cleanupDueMessages } from './message-cleanup.js';
import { t } from './i18n.js';
import { hasCurrentConsent } from './consent.js';

const RETENTION_DAYS = 120; // reports kept for streaks

// Kept in memory while the Worker instance is warm (saves a getMe call and
// repeated writes on every update).
let cachedBotInfo = null;
const seen = new Set();
function markSeen(key) {
  if (seen.size > 5000) seen.clear();   // keep memory bounded
  seen.add(key);
}

function validWebhookSecret(secret) {
  return typeof secret === 'string' && /^[A-Za-z0-9_-]{1,256}$/.test(secret);
}

function equalWebhookSecret(expected, received) {
  if (typeof received !== 'string' || expected.length !== received.length) return false;
  let difference = 0;
  for (let i = 0; i < expected.length; i++) {
    difference |= expected.charCodeAt(i) ^ received.charCodeAt(i);
  }
  return difference === 0;
}

const isGroup = (ctx) => ctx.chat?.type === 'group' || ctx.chat?.type === 'supergroup';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

async function cleanup(database) {
  await database.prepare('DELETE FROM webhook_updates WHERE received_at < ?').bind(seats.nowSec() - 2*86400).run();
  await database.prepare(`DELETE FROM bot_state WHERE chat_id=0 AND
    (key GLOB 'translation_*_[0-9]*_??' OR key GLOB 'group_translate_dictionary_*')
    AND json_valid(value) AND json_extract(value,'$.created_at') <
      CASE WHEN key GLOB 'translation_*' THEN ? ELSE ? END`).bind(Date.now()-86400000,seats.nowSec()-86400).run();
  const cutoff = DateTime.now().setZone(logic.TEHRAN).minus({ days: RETENTION_DAYS }).toISODate();
  await db.deleteOldReports(database, cutoff);
  await db.deleteOldEvents(database, seats.nowSec() - 14 * 86400);
  await db.deleteOldTranslationUsageEvents(database, Date.now() - 86400000);
  await db.pruneAiQuotaState(database);
  const twoYearsAgo = DateTime.now().setZone(logic.TEHRAN).minus({ years: 2 });
  await db.purgeExpiredPersonalRecords(database, Math.floor(twoYearsAgo.toSeconds()), twoYearsAgo.toISODate());
}

/**
 * Logs an error, tells the admin (at most once every 5 minutes; works even if the
 * database is the problem) and tells the user in private chats.
 */
async function reportError(bot, env, err) {
  const e = err?.error ?? err;
  console.error('Bot error:', e?.description || e?.message || 'Unknown error');
  try {
    let last = 0;
    try { last = Number((await db.getState(env.DB, 0, 'last_error_ts')) || 0); } catch { /* db down */ }
    if (seats.nowSec() - last > 300) {
      try { await db.setState(env.DB, 0, 'last_error_ts', String(seats.nowSec())); } catch { /* db down */ }
      await seats.notifyAdmins(bot, env,
        `⚠️ Bot error: ${String(e?.description || e?.message || e).slice(0, 600)}\nupdate ${err?.ctx?.update?.update_id ?? '-'}`);
    }
  } catch (x) { console.error('error report failed', x); }
  try {
    const ctx = err?.ctx;
    if (ctx?.chat?.type === 'private' && ctx.from) {
      let lang = 'en';
      try { lang = (await db.getUser(env.DB, ctx.from.id))?.lang || 'en'; } catch { /* db down */ }
      await ctx.reply(t(lang, 'error_generic'));
    }
  } catch { /* ignore */ }
}

export function createBot(env, executionCtx = null) {
  const cfg = {};
  if (env.API_ROOT) cfg.client = { apiRoot: env.API_ROOT };
  if (cachedBotInfo) cfg.botInfo = cachedBotInfo;     // skips getMe on every update
  const bot = new Bot(env.BOT_TOKEN, cfg);
  const notify = (text) => seats.notifyAdmins(bot, env, text);

  // Commands are case-insensitive. They are deleted after processing because
  // the command itself is not useful chat history; meaningful replies/results stay.
  bot.use(async (ctx, next) => {
    const m = ctx.message;
    // Telegram command entities stop at a hyphen, e.g. /d in /d-themes.
    const alias = m?.text?.match(/^\/(d-themes|e-themes)(@[A-Za-z0-9_]+)?(?=\s|$)/i);
    // A hyphen terminates Telegram's command entity. Never pass a retired
    // suffix to the bilingual translator as though it were part of the word.
    if (/^\/translate-/i.test(m?.text || '')) return;
    if (alias) {
      m.text = alias[0].replace('-', '_') + m.text.slice(alias[0].length);
      m.entities = [{ type: 'bot_command', offset: 0, length: alias[0].length }, ...(m.entities || []).filter(e => e.offset >= alias[0].length)];
    }
    const e = m?.entities?.find((x) => x.type === 'bot_command' && x.offset === 0);
    const commandMessage = e ? { chatId: m.chat.id, messageId: m.message_id } : null;
    if (e && m.text) {
      const tok = m.text.slice(0, e.length);
      const at = tok.indexOf('@');
      const lowered = (at === -1 ? tok : tok.slice(0, at)).toLowerCase() + (at === -1 ? '' : tok.slice(at));
      m.text = lowered + m.text.slice(e.length);
    }
    if (commandMessage && m.text.includes('@')) {
      const target = m.text.slice(0, e.length).split('@')[1];
      if (target && target.toLowerCase() !== ctx.me.username.toLowerCase()) return;
    }
    if (ctx.chat?.type === 'private' && ctx.from) {
      // A paused button must not cancel an active report, quiz or review.
      if(ctx.callbackQuery?.data==='fb:points' || (commandMessage && /^\/points(?:@\w+)?(?:\s|$)/.test(m.text))) return next();
      const data = ctx.callbackQuery?.data || '';
      const command = m?.text?.split(/[\s@]/)[0];
      if (commandMessage || (data && !data.startsWith('fb:'))) {
        await db.delState(env.DB,0,`feedback_input_${ctx.from.id}`);
      }
      if ((commandMessage || data) && seats.isAdminId(env,ctx.from.id)) {
        const modes = ['dict_edit','reply','ann_edit','ann_new','group_bcast_input','bcast','faq_add',
          'faq_editq','faq_edita','grpm','rules_edit','texts_edit'];
        const keys = modes.map(mode => mode+'_'+ctx.from.id);
        await env.DB.prepare(`DELETE FROM bot_state WHERE chat_id=0 AND key IN (${keys.map(() => '?').join(',')})`)
          .bind(...keys).run();
      }
      if (commandMessage ||
          /^(?:fb:|review:|a:menu$|help$|faq$|menu$|ai_support$|sup$|rules:withdraw$)/.test(data)) {
        await env.DB.prepare('DELETE FROM bot_state WHERE chat_id=0 AND key IN (?,?)')
          .bind(`report_mode_${ctx.from.id}`,`report_words_${ctx.from.id}`).run();
      }
      if (['/start','/panel','/report','/help','/support','/faq','/suggestions','/points'].includes(command) ||
          /^(?:fb:|review:)/.test(data) ||
          /^(?:menu|help|ai_support|faq:ask|faqq:\d+|r:start|report|sup|a:menu)$/.test(data)) {
        await env.DB.prepare('DELETE FROM bot_state WHERE chat_id=0 AND key IN (?,?,?)')
          .bind(`report_quiz_active_${ctx.from.id}`,`ai_support_${ctx.from.id}`,`support_${ctx.from.id}`).run();
      }
    }
    if (commandMessage?.messageId) {
      await bot.api.deleteMessage(commandMessage.chatId, commandMessage.messageId).catch(() => {});
    }
    await next();
  });

  bot.use(async (ctx, next) => {
    if (!ctx.from || ctx.chatMember || seats.isAdminId(env, ctx.from.id)) return next();
    let banned = false;
    try { banned = await db.isBotAccessBanned(env.DB, ctx.from.id); }
    catch (e) { console.error('global access-ban check failed', e?.message || e); throw e; }
    if (!banned) return next();
    const user = await db.getUser(env.DB, ctx.from.id).catch(() => null);
    const key = user?.consent_withdrawn_at ? 'consent_withdrawn_blocked' : 'bot_access_banned';
    if (ctx.callbackQuery) {
      await ctx.answerCallbackQuery({ text: t(user?.lang || 'en', key), show_alert: true }).catch(() => {});
    } else if (ctx.chat?.type === 'private') {
      await ctx.reply(t(user?.lang || 'en', key)).catch(() => {});
    } else if (ctx.message) {
      await ctx.deleteMessage().catch(() => {});
    }
  });

  // send a group message; the previous one of the same kind in that chat is deleted
  const say = (ctx, key, text, extra) =>
    replaceMessage(ctx.api, env.DB, ctx.chat.id, key, () => ctx.reply(text, extra));


  // is this user allowed to run admin commands in this chat?
  async function isChatAdmin(ctx) {
    if (seats.isAdminId(env, ctx.from.id)) return true;
    try {
      const m = await ctx.api.getChatMember(ctx.chat.id, ctx.from.id);
      return m.status === 'administrator' || m.status === 'creator';
    } catch { return false; }
  }

  // ---------- private chat (menus, onboarding, admin panel, /help /rules /faq /id) ----------
  // Learning module must be initialized first to provide handlers
  const scheduleDelete = async (chatId, messageId, delaySeconds = 30, trigger = 'timer') => {
    const deleteAt = trigger === 'next_action' ? 0 : seats.nowSec() + Math.max(1, Number(delaySeconds) || 30);
    try {
      await db.scheduleMessageDeletion(env.DB, chatId, messageId, deleteAt, trigger);
    } catch (e) {
      console.error('could not queue temporary message deletion', chatId, messageId, e?.message || e);
    }
    // Cloudflare waitUntil gives us a near-30-second deletion; the D1 cron queue
    // remains the durable fallback if the Worker invocation is terminated.
    if (trigger === 'timer' && executionCtx?.waitUntil) {
      const waitMs = Math.max(1000, Math.max(1, Number(delaySeconds) || 30) * 1000 - 2500);
      const task = new Promise(resolve => setTimeout(async () => {
        try { await bot.api.deleteMessage(chatId, messageId); } catch {}
        try { await db.deleteMessageDeletionByMessage(env.DB, chatId, messageId); } catch {}
        resolve();
      }, waitMs));
      try { executionCtx.waitUntil(task); }
      catch (e) { console.warn('Worker waitUntil timer unavailable; D1 cleanup cron will delete the message', e?.message || e); }
    }
  };

  const sendTemporary = async (ctx, text, extra = {}, options = {}) => {
    const sent = await ctx.reply(text, extra);
    await scheduleDelete(ctx.chat.id, sent.message_id, options.delaySeconds ?? 30, options.trigger || 'timer');
    return sent;
  };

  const helpers = {
    defer: executionCtx?.waitUntil ? task=>executionCtx.waitUntil(task) : null,
    gate: async (ctx) => {
      // Learning commands should offer the same onboarding as the Write report button.
      if (ctx.chat?.type === 'private') return priv.gate(ctx);
      const user = await db.getUser(env.DB, ctx.from.id);
      if (!user) return null;
      if (user.consent_withdrawn_at) { await ctx.reply(t(user.lang || 'en', 'consent_withdrawn_blocked')).catch(() => {}); return null; }
      if (!hasCurrentConsent(user)) {
        const username = String(bot.botInfo?.username || env.BOT_USERNAME || '').replace(/^@/, '');
        const link = username ? `https://t.me/${username}?start=consent` : null;
        await ctx.reply(t(user.lang || 'en', 'onboarding_required'), link ? { reply_markup: new InlineKeyboard().url(t(user.lang || 'en', 'b_open_bot'), link) } : {}).catch(() => {});
        return null;
      }
      if (user.lang === 'de' && !['fa', 'en'].includes(user.translation_lang)) {
        await ctx.reply(t('de', 'translation_language_required')).catch(() => {});
        return null;
      }
      try {
        const member = await ctx.api.getChatMember(env.ANNOUNCE_CHANNEL_ID || seats.ANNOUNCE_CHANNEL, user.user_id);
        if (!['member', 'administrator', 'creator'].includes(member.status)) return null;
      } catch { return null; }
      return user;
    },
    show: async (ctx, text, kb, extra = {}) => {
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
    },
    showMenu: async (ctx, user) => {
      const kb = new InlineKeyboard().text('🏠 Main menu', 'menu');
      const chatId = ctx.chat.id;
      await replaceMessage(ctx.api, env.DB, chatId, 'screen',
        () => ctx.reply(t(user.lang, 'menu'), { reply_markup: kb }));
    },
    backKb: (lang) => new InlineKeyboard().text(t(lang, 'b_back'), 'menu'),
    isAdmin: (id) => seats.isAdminId(env, id),
    adminIds: () => seats.adminIds(env),
    refreshDailyStatus,
    scheduleDelete,
    sendTemporary,
    dmThenNote: async (ctx, lang, sendFn) => {
      try {
        await sendFn(ctx.api);
        const sent = await replaceMessage(ctx.api, env.DB, ctx.chat.id, 'note', () => ctx.reply(t(lang, 'dm_ok')));
        if (sent?.message_id) await scheduleDelete(ctx.chat.id, sent.message_id, 30, 'timer');
      } catch {
        const sent = await replaceMessage(ctx.api, env.DB, ctx.chat.id, 'note',
          () => ctx.reply(t(lang, 'dm_fail', { bot: ctx.me.username })));
        if (sent?.message_id) await scheduleDelete(ctx.chat.id, sent.message_id, 30, 'timer');
      }
    },
  };
  registerTestReset(bot,env);
  registerThemeCommands(bot, env);
  registerLocks(bot, env);
  const learning = registerLearning(bot, env, helpers);
  const priv = registerPrivate(bot, env, learning, helpers);

  // ---------- group commands ----------
  bot.command('ping', (ctx) => say(ctx, 'ping', 'pong'));

  bot.command('status', async (ctx) => {
    if (!isGroup(ctx)) return;
    await db.registerGroup(env.DB, ctx.chat.id, ctx.chat.title);
    await refreshDailyStatus(bot, env.DB, ctx.chat.id);
  });

  const htmlEscape = (value) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const userMention = (id, name) => `<a href="tg://user?id=${Number(id)}">${htmlEscape(name || `User ${id}`)}</a> (ID <code>${Number(id)}</code>)`;

  bot.command('flag', async (ctx) => {
    if (!isGroup(ctx)) return;
    const replied = ctx.message?.reply_to_message;
    if (!replied) return say(ctx, 'flag', '🚩 Reply directly to a bot-posted report with /flag.');
    const chatId = ctx.chat.id;
    const flaggerId = ctx.from.id;
    const report = await db.getReportByMessageId(env.DB, chatId, replied.message_id);
    if (!report) return say(ctx, 'flag', '🔎 I could not find a saved report for that message. Reply directly to the report posted by the bot.');
    if (flaggerId === report.user_id) {
      const author = await db.getUser(env.DB, report.user_id);
      await seats.notifyAdmins(bot, env,
        `🚫 Self-flag blocked: ${userMention(report.user_id, author?.first_name || author?.username)} tried to flag their own report in chat <code>${chatId}</code>.`,
        { parse_mode: 'HTML' });
      return say(ctx, 'flag', '🚫 You cannot flag your own report.');
    }
    const { added, count } = await db.addFlag(env.DB, report.id, flaggerId);
    if (!added) return say(ctx, 'flag', 'ℹ️ You already flagged this report.');
    const author = await db.getUser(env.DB, report.user_id);
    const flagger = await db.getUser(env.DB, flaggerId);
    const authorLabel = userMention(report.user_id, author?.first_name || author?.username);
    const flaggerLabel = userMention(flaggerId, flagger?.first_name || flagger?.username);
    if (count >= 3) {
      await db.invalidateReport(env.DB, report.id);
      await refreshDailyStatus(bot, env.DB, chatId).catch(e => console.error('daily status refresh after invalidation failed', e));
      await seats.notifyAdmins(bot, env, `❌ Report by ${authorLabel} INVALIDATED in chat <code>${chatId}</code> (3 flags).`, { parse_mode: 'HTML' });
      return say(ctx, 'flag', '❌ Report invalidated (3 flags).');
    }
    await seats.notifyAdmins(bot, env, `🚩 ${flaggerLabel} flagged the report by ${authorLabel} in chat <code>${chatId}</code>. Flags: ${count}/3`, { parse_mode: 'HTML' });
    return say(ctx, 'flag', `🚩 Flag registered (${count}/3).`);
  });

  bot.command('invalidate', async (ctx) => {
    if (!isGroup(ctx)) return;
    if (!(await isChatAdmin(ctx))) return say(ctx, 'flag', '⛔ Admins only.');
    const replied = ctx.message?.reply_to_message;
    if (!replied) return say(ctx, 'flag', '🗑 Reply directly to a bot-posted report with /invalidate.');
    const report = await db.getReportByMessageId(env.DB, ctx.chat.id, replied.message_id);
    if (!report) return say(ctx, 'flag', '🔎 I could not find a saved report for that message.');
    await db.invalidateReport(env.DB, report.id);
    await refreshDailyStatus(bot, env.DB, ctx.chat.id).catch(e => console.error('daily status refresh after admin invalidation failed', e));
    const author = await db.getUser(env.DB, report.user_id);
    await seats.notifyAdmins(bot, env,
      `🗑 Report by ${userMention(report.user_id, author?.first_name || author?.username)} invalidated by admin ${userMention(ctx.from.id, ctx.from.first_name || ctx.from.username)} in chat <code>${ctx.chat.id}</code>.`,
      { parse_mode: 'HTML' });
    return say(ctx, 'flag', '🗑 Report invalidated. ✅');
  });

  // Permanent, per-group moderation. Reply to a member's message with /kick or /unban.
  const resolveModerationTarget = (ctx) => {
    const repliedUser = ctx.message?.reply_to_message?.from;
    if (repliedUser?.id) return repliedUser;
    const id = Number(String(ctx.match || '').trim().split(/\s+/)[0]);
    return Number.isSafeInteger(id) && id > 0 ? { id, first_name: `User ${id}` } : null;
  };

  bot.command('kick', async (ctx) => {
    if (!isGroup(ctx)) return;
    if (!(await isChatAdmin(ctx))) return say(ctx, 'kick', '⛔ Admins only.');
    const target = resolveModerationTarget(ctx);
    if (!target) return say(ctx, 'kick', "👢 Reply to the member's message with /kick, or use /kick USER_ID.");
    if (target.is_bot || seats.isAdminId(env, target.id)) return say(ctx, 'kick', '⛔ I will not manually ban a bot or configured bot admin.');

    let member;
    try { member = await ctx.api.getChatMember(ctx.chat.id, target.id); }
    catch (e) { return say(ctx, 'kick', `❌ Could not check this member: ${htmlEscape(e?.description || e)}`); }
    if (member.user?.is_bot) return say(ctx, 'kick', '⛔ Bots cannot be kicked with this command.');
    if (['administrator', 'creator'].includes(member.status)) return say(ctx, 'kick', '⛔ Group administrators cannot be kicked with this command.');
    const isCurrentMember = member.status === 'member' || (member.status === 'restricted' && member.is_member === true);
    if (!isCurrentMember) return say(ctx, 'kick', 'ℹ️ This user is not currently a member of this group.');

    const group = await db.getLevelGroup(env.DB, ctx.chat.id);
    await db.banGroupMember(env.DB, ctx.chat.id, target.id, ctx.from.id, 'manual /kick');
    try {
      await ctx.api.banChatMember(ctx.chat.id, target.id);
    } catch (e) {
      await db.unbanGroupMember(env.DB, ctx.chat.id, target.id, ctx.from.id).catch(() => {});
      return say(ctx, 'kick', `❌ Telegram could not ban this member. Check the bot's Ban users permission.
${htmlEscape(e?.description || e)}`);
    }

    await db.removeMember(env.DB, ctx.chat.id, target.id).catch(e => console.error('remove kicked member from D1 failed', e?.message || e));
    await db.removeFromQueue(env.DB, target.id).catch(e => console.error('remove kicked member from queue failed', e?.message || e));
    for (const invite of await db.getActiveInvitesForUserInChat(env.DB, target.id, ctx.chat.id)) {
      try { await ctx.api.revokeChatInviteLink(ctx.chat.id, invite.link); } catch {}
      await db.setInviteStatus(env.DB, invite.link, 'revoked');
    }
    const remainingGroups = await db.getUserGroups(env.DB, target.id);
    const storedUser = await db.getUser(env.DB, target.id);
    if (!remainingGroups.length && storedUser?.level) await db.updateUser(env.DB, target.id, { level: null });
    await db.logEvent(env.DB, 'manual_kick', ctx.chat.id, target.id);
    await db.logAnalyticsEvent(env.DB, 'manual_group_ban', {
      userId: target.id, chatId: ctx.chat.id, properties: { admin_id: ctx.from.id, level: group?.level || null },
    }).catch(e => console.warn('manual kick analytics log failed', e?.message || e));
    await refreshDailyStatus(bot, env.DB, ctx.chat.id).catch(e => console.error('daily status refresh after manual kick failed', e?.message || e));
    return say(ctx, 'kick', `🚫 ${userMention(target.id, target.first_name || target.username)} was permanently banned from this group. They cannot rejoin or receive another link until an admin uses /unban.`, { parse_mode: 'HTML' });
  });

  bot.chatType(['group', 'supergroup']).command('unban', async (ctx) => {
    if (!(await isChatAdmin(ctx))) return say(ctx, 'unban', '⛔ Admins only.');
    const target = resolveModerationTarget(ctx);
    if (!target) return say(ctx, 'unban', "🔓 Reply to the user's message with /unban, or use /unban USER_ID.");
    // Persist the release of the manual ban before asking Telegram to lift its
    // ban. If D1 is unavailable, leave Telegram's ban in place rather than
    // accidentally allowing a join that the database would immediately re-ban.
    let changed = false;
    try { changed = await db.unbanGroupMember(env.DB, ctx.chat.id, target.id, ctx.from.id); }
    catch (e) { return say(ctx, 'unban', `❌ Could not update the ban record in the database; the Telegram ban was left unchanged.\n${htmlEscape(e?.message || e)}`); }
    try { await ctx.api.unbanChatMember(ctx.chat.id, target.id, { only_if_banned: true }); }
    catch (e) {
      if (changed) {
        const previous = await db.getGroupBan(env.DB, ctx.chat.id, target.id).catch(() => null);
        await db.banGroupMember(env.DB, ctx.chat.id, target.id, previous?.banned_by || ctx.from.id, previous?.reason || 'manual /kick').catch(rollbackError => console.error('manual unban rollback failed', rollbackError?.message || rollbackError));
      }
      return say(ctx, 'unban', `❌ Telegram could not unban this user: ${htmlEscape(e?.description || e)}`);
    }
    await db.logEvent(env.DB, 'manual_unban', ctx.chat.id, target.id);
    await db.logAnalyticsEvent(env.DB, 'manual_group_unban', {
      userId: target.id, chatId: ctx.chat.id, properties: { admin_id: ctx.from.id },
    }).catch(e => console.warn('manual unban analytics log failed', e?.message || e));
    return say(ctx, 'unban', changed
      ? `✅ ${userMention(target.id, target.first_name || target.username)} is unbanned. They must request a new link themselves.`
      : '✅ Telegram ban removed. No active ReportBot manual-ban record was found; the user must request a new link themselves.',
      { parse_mode: 'HTML' });
  });

  // ---------- register / unregister level groups ----------
  bot.command('addgroup', async (ctx) => {
    if (!isGroup(ctx)) return ctx.reply('Send /addgroup inside the group you want to register.');
    if (!(await isChatAdmin(ctx))) return say(ctx, 'addgroup', '⛔ Admins only.');
    if (String(ctx.match || '').trim().toLowerCase() === 'exclusive') {
      return registerGroupAs(ctx, seats.EXCL);
    }
    const kb = new InlineKeyboard();
    for (const [k, label] of Object.entries(seats.LEVELS)) kb.text(label, `ag:${k}`);
    kb.row().text('🔒 Exclusive (private)', `ag:${seats.EXCL}`);
    await say(ctx, 'addgroup', 'Which level is this group?', { reply_markup: kb });
  });

  async function registerGroupAs(ctx, level) {
    const chatId = ctx.chat.id;
    const reply = (txt) => (ctx.callbackQuery ? ctx.editMessageText(txt) : say(ctx, 'addgroup', txt));
    const exclusive = level === seats.EXCL;

    const me = await ctx.api.getChatMember(chatId, ctx.me.id);
    const missing = [];
    if (me.status !== 'administrator') missing.push('be an admin');
    else {
      if (!exclusive && !me.can_invite_users) missing.push('"Invite users"');
      if (!exclusive && !me.can_restrict_members) missing.push('"Ban users"');
      if (!me.can_delete_messages) missing.push('"Delete messages"');
    }
    if (missing.length) {
      return reply(`⚠️ I need to ${missing.join(', ')}. Fix my admin rights, then send /addgroup again.`);
    }

    await db.registerGroup(env.DB, chatId, ctx.chat.title);
    await db.addLevelGroup(env.DB, chatId, level);
    const pinHint = me.can_pin_messages ? '' : '\n\n📌 For the daily status report to stay pinned, also grant me the “Pin messages” permission. The report will still update without it.';
    await reply((exclusive
      ? '🔒 Registered as EXCLUSIVE group: no queue, no seat limit, joiners are not kicked, no missed-day kicks. Reports, status, reminders, streaks and the language rule work as usual. ✅'
      : `✅ Registered as ${seats.levelLabel(level)} group (max 10 students).`) + pinHint);
    if (!exclusive) await seats.fillSeats(bot, env, level);
  }

  bot.callbackQuery(/^ag:(A2|B1|B2C1|EXCL)$/, async (ctx) => {
    await ctx.answerCallbackQuery().catch(() => {});
    if (!isGroup(ctx) || !(await isChatAdmin(ctx))) return;
    return registerGroupAs(ctx, ctx.match[1]);
  });

  bot.command('removegroup', async (ctx) => {
    if (!isGroup(ctx)) return;
    if (!(await isChatAdmin(ctx))) return say(ctx, 'addgroup', '⛔ Admins only.');
    const kb = new InlineKeyboard().text('Yes, remove', 'rg:yes').text('Cancel', 'rg:no');
    await say(ctx, 'addgroup', 'Unregister this group as a level group?', { reply_markup: kb });
  });

  bot.callbackQuery(/^rg:(yes|no)$/, async (ctx) => {
    await ctx.answerCallbackQuery().catch(() => {});
    if (!isGroup(ctx) || !(await isChatAdmin(ctx))) return;
    if (ctx.match[1] === 'yes') {
      await db.removeLevelGroup(env.DB, ctx.chat.id);
      return ctx.editMessageText('🗑 Group unregistered. ✅');
    }
    return ctx.editMessageText('✖️ Cancelled.');
  });

  // ---------- joins / leaves ----------
  bot.on('chat_member', async (ctx) => {
    // Telegram also sends chat_member updates for channels where the bot is admin.
    // Only learning groups/supergroups may populate the groups and members tables.
    if (!isGroup(ctx)) return;
    const upd = ctx.chatMember;
    const chat = ctx.chat;
    const oldS = upd.old_chat_member.status;
    const newS = upd.new_chat_member.status;
    const user = upd.new_chat_member.user;
    const lg = await db.getLevelGroup(env.DB, chat.id);

    // "restricted" members are still in the chat only if is_member is true
    const inChat = (m) => ['member', 'administrator', 'creator'].includes(m.status) ||
      (m.status === 'restricted' && m.is_member === true);
    const wasIn = inChat(upd.old_chat_member);
    const isIn = inChat(upd.new_chat_member);

    if (!wasIn && isIn && (newS === 'member' || newS === 'restricted')) {
      if (user.is_bot) return;

      const decision = await admit(bot, env, chat, user, upd.invite_link?.invite_link);
      if (decision === 'consent') {
        const username = String(bot.botInfo?.username || env.BOT_USERNAME || '').replace(/^@/, '');
        const link = username ? `https://t.me/${username}?start=consent` : null;
        const promptKey = `consent_join_prompt_${user.id}`;
        if (await db.getState(env.DB, chat.id, promptKey) !== '1') {
          await ctx.api.sendMessage(chat.id,
            `📜 ${userMention(user.id, user.first_name || user.username)} — please open the bot and send /start to read and accept the rules before using its learning features.`,
            link ? { parse_mode: 'HTML', reply_markup: new InlineKeyboard().url('Open bot', link) } : { parse_mode: 'HTML' }).catch(() => {});
          await db.setState(env.DB, chat.id, promptKey, '1');
        }
        return;
      }

      if (decision !== 'joined') return;
      markSeen(`${chat.id}:${user.id}`);
      await db.logEvent(env.DB, 'join', chat.id, user.id);
      if (lg) await refreshDailyStatus(bot, env.DB, chat.id).catch(e => console.error('daily status refresh after join failed', e));

      // When the user follows their personal invite URL and successfully joins,
      // remove that invitation message and replace it with the current private menu.
      const inviteMessageId = Number(await db.getState(env.DB, user.id, 'group_invite_message_id') || 0);
      if (inviteMessageId) {
        await bot.api.deleteMessage(user.id, inviteMessageId).catch(() => {});
        await db.delState(env.DB, user.id, 'group_invite_message_id');
        await priv.openMainMenu(user.id).catch(e => console.error('open private menu after invite join failed', user.id, e?.description || e?.message || e));
      }
    }

    if (wasIn && !isIn) {
      await db.delState(env.DB, chat.id, `pending_join_${user.id}`);
      await db.removeMember(env.DB, chat.id, user.id);
      seen.delete(`${chat.id}:${user.id}`);
      if (lg) {
        await db.logEvent(env.DB, 'leave', chat.id, user.id);
        const u = await db.getUser(env.DB, user.id);
        if (u && u.level === lg.level) await db.updateUser(env.DB, user.id, { level: null });
        if (lg.level !== seats.EXCL) await seats.fillSeats(bot, env, lg.level);
        await refreshDailyStatus(bot, env.DB, chat.id).catch(e => console.error('daily status refresh after leave failed', e));
      }
    }
  });

  // auto-delete "X joined" / "X left" service messages
  bot.on(['message:new_chat_members', 'message:left_chat_member'], async (ctx) => {
    if (!isGroup(ctx)) return;
    await ctx.deleteMessage().catch(() => {});
  });

  // Telegram creates a separate service message every time a message is pinned
  // or unpinned. Keep the actual daily-status message, but remove that noisy notice.
  bot.on('message:pinned_message', async (ctx) => {
    if (!isGroup(ctx)) return;
    const pinnedId = Number(ctx.message?.pinned_message?.message_id || 0);
    if (!pinnedId) return;
    let dailyIds = [];
    try { dailyIds = JSON.parse(await db.getState(env.DB, ctx.chat.id, 'daily_status_ids') || '[]').map(Number); } catch {}
    // Do not suppress legitimate pin notifications for unrelated admin/member pins.
    if (dailyIds.includes(pinnedId)) await ctx.deleteMessage().catch(() => {});
  });

  // private text nobody else handled (unknown commands) -> menu. Must come after all commands.
  bot.chatType('private').on('message:text', priv.fallback);

  // ---------- messages in groups ----------
  bot.on('message:text', async (ctx) => {
    if (!ctx.from || !isGroup(ctx)) return;
    const chatId = ctx.chat.id;
    const text = ctx.message.text;

    // Language rule: no Persian / Arabic script
    if (logic.hasPersianArabic(text)) {
      const [deleted, prev] = await Promise.all([
        ctx.deleteMessage().then(() => true, () => false),
        db.getState(env.DB, chatId, 'persian_warn'),
      ]);
      if (!deleted) {
        await notify(`Could not delete Persian message in chat ${chatId}. Give the bot "Delete messages" permission.`);
      }
      const name = esc(ctx.from.first_name || ctx.from.username || 'User');
      const [m] = await Promise.all([
        ctx.reply(
          `Persisch ist nicht erlaubt\n👤 <a href="tg://user?id=${ctx.from.id}">${name}</a> (ID: <code>${ctx.from.id}</code>)`,
          { parse_mode: 'HTML' }
        ),
        prev ? ctx.api.deleteMessage(chatId, Number(prev)).catch(() => {}) : null,
      ]);
      await db.setState(env.DB, chatId, 'persian_warn', String(m.message_id));
      return;
    }

    const consentUser = await db.getUser(env.DB, ctx.from.id).catch(() => null);
    if (!hasCurrentConsent(consentUser)) {
      const promptKey = `consent_join_prompt_${ctx.from.id}`;
      if (await db.getState(env.DB, chatId, promptKey) !== '1') {
        const username = String(bot.botInfo?.username || env.BOT_USERNAME || '').replace(/^@/, '');
        const link = username ? `https://t.me/${username}?start=consent` : null;
        await ctx.reply('Please open the bot in a private chat and send /start to read and accept the rules before using its learning features.',
          link ? { reply_markup: new InlineKeyboard().url('Open bot', link) } : {}).catch(() => {});
        await db.setState(env.DB, chatId, promptKey, '1');
      }
      return;
    }

    if (!await allowedActivity(env,chatId,ctx.from.id)) return;

    // Keep active learners from being mistaken for abandoned memberships by the two-year retention job.
    await db.touchMemberLastSeen(env.DB, chatId, ctx.from.id, seats.nowSec()).catch(e => console.warn('member activity timestamp failed', e?.message || e));

    // register group + member once per warm instance, in one DB round trip
    const key = `${chatId}:${ctx.from.id}`;
    if (!seen.has(key)) {
      const lg = await db.getLevelGroup(env.DB,chatId);
      if (!lg || lg.level === seats.EXCL || seats.isAdminId(env,ctx.from.id)) {
        await db.touchMember(env.DB, chatId, ctx.chat.title, ctx.from.id,
          ctx.from.username || ctx.from.first_name, logic.todayTehran(), ctx.from.first_name || null);
      }
      markSeen(key);
      if (await db.getLevelGroup(env.DB, chatId)) {
        await refreshDailyStatus(bot, env.DB, chatId).catch(e => console.error('daily status refresh after member activity failed', e));
      }
    }

    // NOTE: Report submission is now handled via private chat "Write report" button.
    // The old #bericht group listener has been removed.
    // Group messages are still tracked for presence and language rules.
  });

  bot.catch((err) => reportError(bot, env, err));

  return bot;
}

export async function processReceipt(env, id, executionCtx = null) {
  const now = seats.nowSec();
  const row = await env.DB.prepare(`UPDATE webhook_updates SET attempts=attempts+1,lease_until=?
    WHERE update_id=? AND payload IS NOT NULL AND lease_until<=? AND attempts<3 RETURNING payload,attempts`)
    .bind(now + 120,id,now).first();
  if (!row) return false;
  const update = JSON.parse(row.payload);
  const bot = createBot(env, executionCtx);
  await bot.init();
  cachedBotInfo = bot.botInfo;
  const activeChatId = update.message?.chat?.id ?? update.edited_message?.chat?.id
    ?? update.callback_query?.message?.chat?.id ?? update.my_chat_member?.chat?.id ?? update.chat_member?.chat?.id;
  if (activeChatId != null) await cleanupChatMessages(bot, env.DB, activeChatId, true).catch(e => console.error('Cleanup failed',e.message));
  // Explicit handler errors may already have side effects. Report them, and only
  // retry initialization failures or work interrupted before completion.
  try { await bot.handleUpdate(update); } catch (e) { await reportError(bot,env,e); }
  await env.DB.prepare('UPDATE webhook_updates SET payload=NULL,lease_until=0 WHERE update_id=? AND attempts=?')
    .bind(id,row.attempts).run();
  return true;
}

export async function recoverReceipts(env) {
  const now = seats.nowSec();
  const pending = await env.DB.prepare(`SELECT update_id,attempts,received_at FROM webhook_updates
    WHERE payload IS NOT NULL AND lease_until<=? ORDER BY update_id LIMIT 2`).bind(now).all();
  for (const row of pending.results) {
    if (row.attempts >= 3 || row.received_at < now - 600) {
      await env.DB.prepare('UPDATE webhook_updates SET payload=NULL WHERE update_id=? AND lease_until<=?')
        .bind(row.update_id,now).run();
      console.error('Interrupted update expired',row.update_id);
    } else await processReceipt(env,row.update_id);
  }
}

export default {
  async fetch(request, env, executionCtx) {
    if (new URL(request.url).pathname===menuPath && !request.headers.has('x-telegram-bot-api-secret-token')) {
      if(!validWebhookSecret(env.WEBHOOK_SECRET))return new Response(null,{status:503});
      return handleMenu(request,env,async user=>{
        const bot=createBot(env,executionCtx);
        await bot.init();
        // This authenticated endpoint can only invoke the caller's own /start.
        await bot.handleUpdate({update_id:0,message:{message_id:0,from:user,chat:{id:user.id,type:'private'},
          date:seats.nowSec(),text:'/start',entities:[{type:'bot_command',offset:0,length:6}]}});
      });
    }
    if (request.method !== 'POST') return new Response('Reportbot is running', { status: 200 });
    const expectedSecret = typeof env.WEBHOOK_SECRET === 'string' ? env.WEBHOOK_SECRET : '';
    if (!validWebhookSecret(expectedSecret)) {
      console.error('Webhook rejected: WEBHOOK_SECRET is missing or invalid');
      return new Response('Webhook not configured', { status: 503 });
    }
    const receivedSecret = request.headers.get('X-Telegram-Bot-Api-Secret-Token');
    if (!equalWebhookSecret(expectedSecret, receivedSecret)) {
      return new Response('Unauthorized', { status: 401 });
    }
    let update;
    try { update = await request.json(); } catch { return new Response('Invalid JSON', { status: 400 }); }
    if (!Number.isSafeInteger(update?.update_id)) return new Response('Invalid update', { status: 400 });
    // Persist before acknowledging Telegram. A repeated POST for the same ID does
    // not run the handler again, even if it arrives on a different Worker isolate.
    try {
      await ensureSchema(env.DB);
      const accepted = await env.DB.prepare(`INSERT OR IGNORE INTO webhook_updates
        (update_id,payload,received_at) VALUES (?,?,?)`)
        .bind(update.update_id, JSON.stringify(update), seats.nowSec()).run();
      if (accepted.meta.changes) {
        const task = processReceipt(env, update.update_id, executionCtx).catch(e => console.error('Receipt pending',e.message));
        if (executionCtx?.waitUntil) executionCtx.waitUntil(task);
        else await task;
      }
    } catch (e) {
      console.error('Webhook persistence unavailable',e.message);
      return new Response('Retry later', { status: 503 });
    }
    return new Response('ok');
  },

  async scheduled(event, env) {
    await ensureSchema(env.DB);
    const bot = seats.cronBot(Bot, env);
    if (event.cron === '30 20 * * *') {          // 00:00 Tehran
      try { await closeDueReportComprehensionQuizzes(bot, env.DB); } catch (e) { console.error('closeDueReportComprehensionQuizzes failed', e); }
      try { await seats.clearPreviousDayReminders(bot, env); } catch (e) { console.error('clearPreviousDayReminders failed', e); }
      try { await postDailyReports(bot, env.DB, env.ANNOUNCE_CHANNEL_ID || seats.ANNOUNCE_CHANNEL); } catch (e) { console.error('postDailyReports failed', e); }
      try { await postDailyThemes(bot, env); } catch (e) { console.error('postDailyThemes failed', e); }
      try { await seats.enforceMissedDays(bot, env); } catch (e) { console.error('enforceMissedDays failed', e); }
      try { await cleanup(env.DB); } catch (e) { console.error('cleanup failed', e); }
      try { await seats.sendAdminSummary(bot, env); } catch (e) { console.error('sendAdminSummary failed', e); }
    } else if (event.cron === '* * * * *') {     // every minute
      try { await recoverReceipts(env); } catch (e) { console.error('Pending update retry',e.message); }
      try { await closeDueReportComprehensionQuizzes(bot, env.DB); } catch (e) { console.error('closeDueReportComprehensionQuizzes failed', e); }
      // Recover a failed midnight send without spending AI quota or re-posting successful topics.
      if (new Date(event.scheduledTime ?? Date.now()).getUTCMinutes() % 15 === 5) {
        try { await postDailyThemes(bot, env); } catch (e) { console.error('Theme retry failed', e.message); }
      }
      try { await finishDepartures(bot, env); } catch (e) { console.error('Level cleanup', e.message); }
      try { await seats.expireInvites(bot, env); } catch (e) { console.error('expireInvites failed', e); }
      for (const l of Object.keys(seats.LEVELS)) {
        try { await seats.fillSeats(bot, env, l); } catch (e) { console.error(`fillSeats ${l} failed`, e); }
      }
      try { await syncMenu(bot, env); } catch (e) { console.error('Menu sync failed', e.description || e.message); }
      try { await seats.deliveryTick(bot, env); } catch (e) { console.error('deliveryTick failed', e); }
      try { await cleanupDueMessages(bot, env.DB); } catch (e) { console.error('temporary message cleanup failed', e); }
      try { await seats.rehashTick(env); } catch (e) { console.error('rehashTick failed', e); }
    } else if (event.cron === '30 16 * * *') {   // 20:00 Tehran
      try { await seats.sendReminders(bot, env); } catch (e) { console.error('sendReminders failed', e); }
    }
  },
};
