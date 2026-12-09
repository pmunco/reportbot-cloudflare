import { Bot, InlineKeyboard, webhookCallback } from 'grammy';
import { DateTime } from 'luxon';
import * as db from './db.js';
import * as logic from './logic.js';
import * as seats from './seats.js';
import { registerPrivate } from './private.js';
import { helpText } from './i18n.js';

const RETENTION_DAYS = 120; // reports kept for streaks

// Kept in memory while the Worker instance is warm (saves a getMe call and
// repeated writes on every update).
let cachedBotInfo = null;
const seen = new Set();

const isGroup = (ctx) => ctx.chat?.type === 'group' || ctx.chat?.type === 'supergroup';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

async function buildReportText(database, chatId, today = null) {
  today = today || logic.todayTehran();
  const since = logic.lastDays(today)[0];
  const members = await db.getActiveMembers(database, chatId);
  const reports = await db.getReportsSince(database, chatId, since);
  const excuses = await db.getExcusesSince(database, chatId, since);
  return logic.formatReport(logic.buildGrid(members, reports, excuses, today), today);
}

async function postDailyReport(bot, database) {
  const yesterday = DateTime.now().setZone(logic.TEHRAN).minus({ days: 1 }).toISODate();
  for (const group of await db.getGroups(database)) {
    try {
      await bot.api.sendMessage(group.chat_id, await buildReportText(database, group.chat_id, yesterday));
    } catch (e) {
      console.error(`Report failed for chat ${group.chat_id}:`, e);
    }
  }
}

async function cleanup(database) {
  const cutoff = DateTime.now().setZone(logic.TEHRAN).minus({ days: RETENTION_DAYS }).toISODate();
  await db.deleteOldReports(database, cutoff);
  await db.deleteOldEvents(database, seats.nowSec() - 14 * 86400);
}

function createBot(env) {
  const cfg = {};
  if (env.API_ROOT) cfg.client = { apiRoot: env.API_ROOT };
  if (cachedBotInfo) cfg.botInfo = cachedBotInfo;     // skips getMe on every update
  const bot = new Bot(env.BOT_TOKEN, cfg);
  const notify = (text) => seats.notifyAdmins(bot, env, text);

  // is this user allowed to run admin commands in this chat?
  async function isChatAdmin(ctx) {
    if (seats.isAdminId(env, ctx.from.id)) return true;
    try {
      const m = await ctx.api.getChatMember(ctx.chat.id, ctx.from.id);
      return m.status === 'administrator' || m.status === 'creator';
    } catch { return false; }
  }

  // ---------- private chat (menus, onboarding, admin panel) ----------
  registerPrivate(bot, env);

  // ---------- general commands ----------
  bot.command('ping', (ctx) => ctx.reply('pong'));

  bot.command('help', async (ctx) => {
    const user = ctx.from ? await db.getUser(env.DB, ctx.from.id) : null;
    await ctx.reply(helpText(user?.lang || 'de'));
  });

  bot.command('status', async (ctx) => {
    if (!isGroup(ctx)) return;
    await db.registerGroup(env.DB, ctx.chat.id, ctx.chat.title);
    await ctx.reply(await buildReportText(env.DB, ctx.chat.id));
  });

  bot.command('flag', async (ctx) => {
    if (!isGroup(ctx) || !ctx.message?.reply_to_message?.from) return;
    const chatId = ctx.chat.id;
    const flaggerId = ctx.from.id;
    const targetId = ctx.message.reply_to_message.from.id;
    if (flaggerId === targetId) {
      await notify(`Self-flag blocked: ${flaggerId} in chat ${chatId}`);
      return;
    }
    const reportId = await db.findReportId(env.DB, chatId, targetId, logic.todayTehran());
    if (!reportId) return;
    const { added, count } = await db.addFlag(env.DB, reportId, flaggerId);
    if (!added) return;
    if (count >= 3) {
      await db.invalidateReport(env.DB, reportId);
      await notify(`${targetId} report INVALIDATED in chat ${chatId} (3 flags)`);
    } else {
      await notify(`${flaggerId} flagged ${targetId} in chat ${chatId}. Flags: ${count}/3`);
    }
  });

  bot.command('invalidate', async (ctx) => {
    if (!isGroup(ctx) || !ctx.message?.reply_to_message?.from) return;
    if (!(await isChatAdmin(ctx))) return;
    const targetId = ctx.message.reply_to_message.from.id;
    const reportId = await db.findReportId(env.DB, ctx.chat.id, targetId, logic.todayTehran());
    if (!reportId) return;
    await db.invalidateReport(env.DB, reportId);
    await notify(`${targetId} report invalidated by admin ${ctx.from.id} in chat ${ctx.chat.id}`);
  });

  // ---------- register / unregister level groups ----------
  bot.command('addgroup', async (ctx) => {
    if (!isGroup(ctx)) return ctx.reply('Send /addgroup inside the group you want to register.');
    if (!(await isChatAdmin(ctx))) return;
    if (String(ctx.match || '').trim().toLowerCase() === 'exclusive') {
      return registerGroupAs(ctx, seats.EXCL);
    }
    const kb = new InlineKeyboard();
    for (const [k, label] of Object.entries(seats.LEVELS)) kb.text(label, `ag:${k}`);
    kb.row().text('🔒 Exclusive (private)', `ag:${seats.EXCL}`);
    await ctx.reply('Which level is this group?', { reply_markup: kb });
  });

  async function registerGroupAs(ctx, level) {
    const chatId = ctx.chat.id;
    const reply = (txt) => (ctx.callbackQuery ? ctx.editMessageText(txt) : ctx.reply(txt));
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
    await reply(exclusive
      ? '🔒 Registered as EXCLUSIVE group: no queue, no seat limit, joiners are not kicked, no missed-day kicks. Reports, status, reminders, streaks and the language rule work as usual.'
      : `✅ Registered as ${seats.levelLabel(level)} group (max 10 students).`);
    if (!exclusive) await seats.fillSeats(bot, env, level);
  }

  bot.callbackQuery(/^ag:(A2|B1|B2C1|EXCL)$/, async (ctx) => {
    await ctx.answerCallbackQuery().catch(() => {});
    if (!isGroup(ctx) || !(await isChatAdmin(ctx))) return;
    return registerGroupAs(ctx, ctx.match[1]);
  });

  bot.command('removegroup', async (ctx) => {
    if (!isGroup(ctx) || !(await isChatAdmin(ctx))) return;
    const kb = new InlineKeyboard().text('Yes, remove', 'rg:yes').text('Cancel', 'rg:no');
    await ctx.reply('Unregister this group as a level group?', { reply_markup: kb });
  });

  bot.callbackQuery(/^rg:(yes|no)$/, async (ctx) => {
    await ctx.answerCallbackQuery().catch(() => {});
    if (!isGroup(ctx) || !(await isChatAdmin(ctx))) return;
    if (ctx.match[1] === 'yes') {
      await db.removeLevelGroup(env.DB, ctx.chat.id);
      return ctx.editMessageText('🗑 Group unregistered.');
    }
    return ctx.editMessageText('Cancelled.');
  });

  // ---------- joins / leaves ----------
  bot.on('chat_member', async (ctx) => {
    const upd = ctx.chatMember;
    const chat = ctx.chat;
    const oldS = upd.old_chat_member.status;
    const newS = upd.new_chat_member.status;
    const user = upd.new_chat_member.user;
    const lg = await db.getLevelGroup(env.DB, chat.id);

    const wasIn = ['member', 'restricted', 'administrator', 'creator'].includes(oldS);
    const isIn = ['member', 'restricted', 'administrator', 'creator'].includes(newS);

    if (!wasIn && isIn && newS === 'member') {
      if (user.is_bot) return;

      if (lg && lg.level !== seats.EXCL && !seats.isAdminId(env, user.id)) {
        const link = upd.invite_link?.invite_link;
        const inv = link ? await db.getInvite(env.DB, link) : null;
        const ok = inv && inv.status === 'active' && inv.user_id === user.id && inv.chat_id === chat.id;
        if (!ok) {
          try { await seats.kickUser(bot, chat.id, user.id); } catch (e) {
            await notify(`Could not kick uninvited user ${user.id} from ${chat.id}: ${e.description || e}`);
          }
          await db.logEvent(env.DB, 'kick_uninvited', chat.id, user.id);
          return;
        }
        await db.setInviteStatus(env.DB, inv.link, 'used');
        try { await ctx.api.revokeChatInviteLink(chat.id, inv.link); } catch { /* ignore */ }
        await db.updateUser(env.DB, user.id, { level: lg.level });
      }

      await db.registerGroup(env.DB, chat.id, chat.title);
      await db.addMember(env.DB, chat.id, user.id, user.username || user.first_name, logic.todayTehran());
      seen.add(`${chat.id}:${user.id}`);
      await db.logEvent(env.DB, 'join', chat.id, user.id);
    }

    if (wasIn && !isIn) {
      await db.removeMember(env.DB, chat.id, user.id);
      seen.delete(`${chat.id}:${user.id}`);
      if (lg) {
        await db.logEvent(env.DB, 'leave', chat.id, user.id);
        const u = await db.getUser(env.DB, user.id);
        if (u && u.level === lg.level) await db.updateUser(env.DB, user.id, { level: null });
        if (lg.level !== seats.EXCL) await seats.fillSeats(bot, env, lg.level);
      }
    }
  });

  // auto-delete "X joined" / "X left" service messages
  bot.on(['message:new_chat_members', 'message:left_chat_member'], async (ctx) => {
    if (!isGroup(ctx)) return;
    await ctx.deleteMessage().catch(() => {});
  });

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
        ctx.from.username || ctx.from.first_name, logic.todayTehran());
      seen.add(key);
    }

    if (logic.classifyMessage(text, 0) === 'ignore') return;   // no #bericht tag
    const since = DateTime.now().setZone(logic.TEHRAN).minus({ days: 30 }).toISODate();
    const hash = logic.textHash(text);
    const [limit, isCopy] = await Promise.all([
      db.getSettings(env.DB, chatId),
      db.isCopy(env.DB, chatId, hash, since),
    ]);
    const result = logic.classifyMessage(text, limit);

    const reply = (msg) => ctx.reply(msg, { reply_parameters: { message_id: ctx.message.message_id } });

    if (result === 'short') {
      return reply(`⚠️ Report too short. Minimum is ${limit} characters, yours has ${text.length}.`);
    }

    if (isCopy) {
      return reply('❌ Rejected: this text matches a report already submitted.');
    }

    const saved = await db.saveReport(
      env.DB, chatId, ctx.from.id, logic.todayTehran(), text, hash, new Date().toISOString()
    );
    return reply(saved
      ? '✅ Report registered for ' + logic.todayTehran() + '.'
      : 'ℹ️ You already have a report for today.');
  });

  bot.catch((err) => console.error('Bot error:', err.error ?? err));
  return bot;
}

export default {
  async fetch(request, env) {
    const bot = createBot(env);
    const res = await webhookCallback(bot, 'cloudflare-mod')(request);
    if (!cachedBotInfo && bot.isInited()) cachedBotInfo = bot.botInfo;
    return res;
  },

  async scheduled(event, env) {
    const bot = new Bot(env.BOT_TOKEN);
    try {
      if (event.cron === '30 20 * * *') {          // 00:00 Tehran
        await postDailyReport(bot, env.DB);
        await seats.enforceMissedDays(bot, env);
        await cleanup(env.DB);
        await seats.sendAdminSummary(bot, env);
      } else if (event.cron === '*/10 * * * *') {  // every 10 min
        await seats.expireInvites(bot, env);
        for (const l of Object.keys(seats.LEVELS)) await seats.fillSeats(bot, env, l);
      } else if (event.cron === '30 16 * * *') {   // 20:00 Tehran
        await seats.sendReminders(bot, env);
      }
    } catch (e) {
      console.error('scheduled failed', event.cron, e);
    }
  },
};
