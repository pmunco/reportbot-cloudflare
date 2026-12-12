import { Bot, InlineKeyboard } from 'grammy';
import { DateTime } from 'luxon';
import * as db from './db.js';
import * as logic from './logic.js';
import * as seats from './seats.js';
import { registerPrivate } from './private.js';
import { registerLearning, postDailyThemes } from './learning.js';
import { replaceMessage } from './replace.js';
import { refreshDailyStatus } from './status.js';
import { ensureSchema } from './schema.js';
import { t } from './i18n.js';

const RETENTION_DAYS = 120; // reports kept for streaks

// Kept in memory while the Worker instance is warm (saves a getMe call and
// repeated writes on every update).
let cachedBotInfo = null;
const seen = new Set();
function markSeen(key) {
  if (seen.size > 5000) seen.clear();   // keep memory bounded
  seen.add(key);
}

const isGroup = (ctx) => ctx.chat?.type === 'group' || ctx.chat?.type === 'supergroup';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

async function postDailyReport(bot, database) {
  // At 00:00 Tehran start a fresh current-day grid (all today's entries pending).
  // It will be edited in place as reports and excuses arrive during the day.
  for (const group of await db.getGroups(database)) {
    try {
      await refreshDailyStatus(bot, database, group.chat_id, { forceNew: true });
    } catch (e) {
      console.error(`Daily status failed for chat ${group.chat_id}:`, e);
    }
  }
}

async function cleanup(database) {
  const cutoff = DateTime.now().setZone(logic.TEHRAN).minus({ days: RETENTION_DAYS }).toISODate();
  await db.deleteOldReports(database, cutoff);
  await db.deleteOldEvents(database, seats.nowSec() - 14 * 86400);
}

/**
 * Logs an error, tells the admin (at most once every 5 minutes; works even if the
 * database is the problem) and tells the user in private chats.
 */
async function reportError(bot, env, err) {
  const e = err?.error ?? err;
  console.error('Bot error:', e);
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

function createBot(env) {
  const cfg = {};
  if (env.API_ROOT) cfg.client = { apiRoot: env.API_ROOT };
  if (cachedBotInfo) cfg.botInfo = cachedBotInfo;     // skips getMe on every update
  const bot = new Bot(env.BOT_TOKEN, cfg);
  const notify = (text) => seats.notifyAdmins(bot, env, text);

  // Commands are not case-sensitive: /Status == /status (the @botname part is kept as is)
  bot.use((ctx, next) => {
    const m = ctx.message;
    const e = m?.entities?.find((x) => x.type === 'bot_command' && x.offset === 0);
    if (e && m.text) {
      const tok = m.text.slice(0, e.length);
      const at = tok.indexOf('@');
      const lowered = (at === -1 ? tok : tok.slice(0, at)).toLowerCase() + (at === -1 ? '' : tok.slice(at));
      m.text = lowered + m.text.slice(e.length);
    }
    return next();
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
  const helpers = {
    gate: async (ctx) => {
      const user = await db.getUser(env.DB, ctx.from.id);
      if (!user) return null;
      if (!user.lang || !user.rules_ok) return null;
      // Check channel membership
      try {
        const member = await ctx.api.getChatMember(env.ANNOUNCE_CHANNEL_ID || seats.ANNOUNCE_CHANNEL, user.user_id);
        if (!['member', 'administrator', 'creator'].includes(member.status)) return null;
      } catch { return null; }
      return user;
    },
    show: async (ctx, text, kb) => {
      const opts = kb ? { reply_markup: kb } : {};
      if (ctx.callbackQuery) {
        try { await ctx.editMessageText(text, opts); return; }
        catch (e) { if (String(e.description || e).includes('not modified')) return; }
      }
      await replaceMessage(ctx.api, env.DB, ctx.chat.id, 'screen', () => ctx.reply(text, opts))
        .catch((err) => console.error('show failed', err));
    },
    showMenu: async (ctx, user) => {
      // Just redirect to menu callback
      const kb = new InlineKeyboard()
        .text('🏠 Main menu', 'menu');
      await ctx.reply(t(user.lang, 'menu'), { reply_markup: kb });
    },
    backKb: (lang) => new InlineKeyboard().text(t(lang, 'b_back'), 'menu'),
    isAdmin: (id) => seats.isAdminId(env, id),
    adminIds: () => seats.adminIds(env),
    refreshDailyStatus,
    dmThenNote: async (ctx, lang, sendFn) => {
      try {
        await sendFn(ctx.api);
        await replaceMessage(ctx.api, env.DB, ctx.chat.id, 'note', () => ctx.reply(t(lang, 'dm_ok')));
      } catch {
        await replaceMessage(ctx.api, env.DB, ctx.chat.id, 'note',
          () => ctx.reply(t(lang, 'dm_fail', { bot: ctx.me.username })));
      }
    },
  };
  const learning = registerLearning(bot, env, helpers);
  const priv = registerPrivate(bot, env, learning);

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

      if (lg && lg.level !== seats.EXCL && !seats.isAdminId(env, user.id)) {
        const link = upd.invite_link?.invite_link;
        const inv = link ? await db.getInvite(env.DB, link) : null;
        const ok = inv && inv.status === 'active' && inv.user_id === user.id && inv.chat_id === chat.id;
        if (!ok) {
          try { await seats.kickUser(bot, chat.id, user.id); } catch (e) {
            await seats.notifyAdmins(bot, env, `⚠️ Could not kick ${userMention(user.id, user.first_name || user.username)} from group <code>${chat.id}</code>: ${htmlEscape(e.description || e)}`, { parse_mode: 'HTML' });
          }
          await db.logEvent(env.DB, 'kick_uninvited', chat.id, user.id);
          return;
        }
        await db.setInviteStatus(env.DB, inv.link, 'used');
        try { await ctx.api.revokeChatInviteLink(chat.id, inv.link); } catch { /* ignore */ }
        await db.updateUser(env.DB, user.id, { level: lg.level });
      }

      await db.registerGroup(env.DB, chat.id, chat.title);
      await db.addMember(env.DB, chat.id, user.id, user.username || user.first_name, logic.todayTehran(), user.first_name || null);
      markSeen(`${chat.id}:${user.id}`);
      await db.logEvent(env.DB, 'join', chat.id, user.id);
      if (lg) await refreshDailyStatus(bot, env.DB, chat.id).catch(e => console.error('daily status refresh after join failed', e));
    }

    if (wasIn && !isIn) {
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

    // register group + member once per warm instance, in one DB round trip
    const key = `${chatId}:${ctx.from.id}`;
    if (!seen.has(key)) {
      await db.touchMember(env.DB, chatId, ctx.chat.title, ctx.from.id,
        ctx.from.username || ctx.from.first_name, logic.todayTehran(), ctx.from.first_name || null);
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

export default {
  async fetch(request, env, executionCtx) {
    if (request.method !== 'POST') return new Response('Reportbot is running', { status: 200 });
    if (env.WEBHOOK_SECRET && request.headers.get('X-Telegram-Bot-Api-Secret-Token') !== env.WEBHOOK_SECRET) {
      return new Response('Unauthorized', { status: 401 });
    }
    let update;
    try { update = await request.json(); } catch { return new Response('Invalid JSON', { status: 400 }); }
    if (!Number.isSafeInteger(update?.update_id)) return new Response('Invalid update', { status: 400 });
    // Acknowledge Telegram promptly; waitUntil keeps AI handling alive within the Worker limit.
    const handle = async () => {
      const bot = createBot(env);
      try {
        await ensureSchema(env.DB);
        await bot.init();
        if (!cachedBotInfo) cachedBotInfo = bot.botInfo;
        await bot.handleUpdate(update);
      } catch (err) { await reportError(bot, env, err); }
    };
    if (executionCtx?.waitUntil) executionCtx.waitUntil(handle());
    else await handle();
    return new Response('ok');
  },

  async scheduled(event, env) {
    await ensureSchema(env.DB);
    const bot = seats.cronBot(Bot, env);
    if (event.cron === '30 20 * * *') {          // 00:00 Tehran
      try { await postDailyReport(bot, env.DB); } catch (e) { console.error('postDailyReport failed', e); }
      try { await postDailyThemes(bot, env); } catch (e) { console.error('postDailyThemes failed', e); }
      try { await seats.enforceMissedDays(bot, env); } catch (e) { console.error('enforceMissedDays failed', e); }
      try { await cleanup(env.DB); } catch (e) { console.error('cleanup failed', e); }
      try { await seats.sendAdminSummary(bot, env); } catch (e) { console.error('sendAdminSummary failed', e); }
    } else if (event.cron === '* * * * *') {     // every minute
      try { await seats.expireInvites(bot, env); } catch (e) { console.error('expireInvites failed', e); }
      for (const l of Object.keys(seats.LEVELS)) {
        try { await seats.fillSeats(bot, env, l); } catch (e) { console.error(`fillSeats ${l} failed`, e); }
      }
      try { await seats.deliveryTick(bot, env); } catch (e) { console.error('deliveryTick failed', e); }
      try { await seats.rehashTick(env); } catch (e) { console.error('rehashTick failed', e); }
    } else if (event.cron === '30 16 * * *') {   // 20:00 Tehran
      try { await seats.sendReminders(bot, env); } catch (e) { console.error('sendReminders failed', e); }
    }
  },
};
