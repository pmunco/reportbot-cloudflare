import { InlineKeyboard } from 'grammy';
import { DateTime } from 'luxon';
import * as db from './db.js';
import * as logic from './logic.js';
import { t } from './i18n.js';

export const LEVELS = { A2: 'A2', B1: 'B1', B2C1: 'B2 / C1' };
export const EXCL = 'EXCL';   // exclusive group: no queue / seat limit / join checks / missed-day kicks
export const levelLabel = (k) => (k === EXCL ? 'Exclusive' : LEVELS[k] || k);
export const DEFAULT_MAX_MISSED = 5;
export const LINK_TTL = 3600;          // invite link lifetime: 1 hour
export const WEEK = 7 * 24 * 3600;     // level change cooldown
export const nowSec = () => Math.floor(Date.now() / 1000);

// ADMIN_ID may hold several ids separated by commas
export const adminIds = (env) =>
  String(env.ADMIN_ID || '').split(',').map((s) => parseInt(s.trim(), 10)).filter(Number.isFinite);
export const isAdminId = (env, id) => adminIds(env).includes(id);

export async function notifyAdmins(bot, env, text) {
  for (const id of adminIds(env)) {
    try { await bot.api.sendMessage(id, text); } catch (e) { console.error('notifyAdmins', e); }
  }
}

// kick = ban + unban (user may come back with a NEW link)
export async function kickUser(bot, chatId, userId) {
  await bot.api.banChatMember(chatId, userId);
  await bot.api.unbanChatMember(chatId, userId, { only_if_banned: true });
}

// Students currently in the group = all members minus admins (incl. the bot)
export async function usedSeats(bot, env, chatId) {
  try {
    const [total, admins] = await Promise.all([
      bot.api.getChatMemberCount(chatId),
      bot.api.getChatAdministrators(chatId),
    ]);
    return Math.max(0, total - admins.length);
  } catch (e) {
    console.error('usedSeats fallback', e);
    return await db.countMembers(env.DB, chatId);
  }
}

export async function freeSeats(bot, env, g) {
  const [used, pending] = await Promise.all([
    usedSeats(bot, env, g.chat_id),
    db.countActiveInvites(env.DB, g.chat_id),
  ]);
  return g.capacity - used - pending;
}

async function createInviteFor(bot, env, g, userId) {
  const expire = nowSec() + LINK_TTL;
  const res = await bot.api.createChatInviteLink(g.chat_id, {
    name: `u${userId}`,
    expire_date: expire,
    member_limit: 1,
  });
  await db.addInvite(env.DB, res.invite_link, userId, g.chat_id, g.level, expire);
  await db.logEvent(env.DB, 'invite', g.chat_id, userId);
  return res.invite_link;
}

export async function sendInvite(bot, env, userId, level, link) {
  const lang = await db.getLang(env.DB, userId);
  const kb = new InlineKeyboard().url(t(lang, 'b_join', { level: levelLabel(level) }), link);
  await bot.api.sendMessage(userId, t(lang, 'invite', { level: levelLabel(level) }), { reply_markup: kb });
}

async function revokeInvite(bot, inv, status) {
  try { await bot.api.revokeChatInviteLink(inv.chat_id, inv.link); } catch { /* already gone */ }
  return status;
}

/** Give free seats of a level to people waiting in the queue (FIFO). */
export async function fillSeats(bot, env, level) {
  if (!(await db.peekQueue(env.DB, level))) return;
  const groups = await db.getLevelGroups(env.DB, level);
  for (const g of groups) {
    let free = await freeSeats(bot, env, g);
    while (free > 0) {
      const next = await db.peekQueue(env.DB, level);
      if (!next) return;

      let link;
      try {
        link = await createInviteFor(bot, env, g, next.user_id);
      } catch (e) {
        console.error('createInvite failed', e);
        await notifyAdmins(bot, env,
          `⚠️ Cannot create invite links in "${levelLabel(level)}" group ${g.chat_id}. ` +
          `Make the bot admin with "Invite users" permission.\n${e.description || e}`);
        return;
      }

      try {
        await sendInvite(bot, env, next.user_id, level, link);
        await db.removeFromQueue(env.DB, next.user_id);
        free--;
      } catch (e) {
        // user blocked the bot / never started it: drop them, free the link
        console.error('sendInvite failed', e);
        await revokeInvite(bot, { chat_id: g.chat_id, link });
        await db.setInviteStatus(env.DB, link, 'revoked');
        await db.removeFromQueue(env.DB, next.user_id);
        await db.updateUser(env.DB, next.user_id, { level: null });
      }
    }
  }
}

/** Days left of the 1-week cooldown after a missed-day kick (0 = none). */
export async function cooldownDays(env, userId) {
  const until = Number((await db.getState(env.DB, 0, `cooldown_${userId}`)) || 0);
  const left = until - nowSec();
  return left > 0 ? Math.ceil(left / 86400) : 0;
}

/**
 * User asks for a seat in `level`.
 * -> {status:'member'|'invited'|'queued', pos?, level?, already?}
 */
export async function requestSeat(bot, env, userId, level) {
  const cd = await cooldownDays(env, userId);
  if (cd) return { status: 'cooldown', days: cd };
  const mem = await db.getUserGroups(env.DB, userId);
  if (mem.some((g) => g.level === level)) return { status: 'member', level };

  const q = await db.getQueueRow(env.DB, userId);
  if (q) return { status: 'queued', level: q.level, pos: await db.queuePosition(env.DB, userId), already: true };

  const invs = await db.getActiveInvitesForUser(env.DB, userId);
  if (invs.length) {
    await sendInvite(bot, env, userId, invs[0].level, invs[0].link);
    return { status: 'invited', level: invs[0].level };
  }

  await db.enqueue(env.DB, userId, level, nowSec());
  await fillSeats(bot, env, level);

  if ((await db.getActiveInvitesForUser(env.DB, userId)).length) return { status: 'invited', level };
  return { status: 'queued', level, pos: await db.queuePosition(env.DB, userId) };
}

/** Remove user from queue, revoke links, kick from level groups. */
export async function cancelUserSeat(bot, env, userId) {
  await db.removeFromQueue(env.DB, userId);
  for (const inv of await db.getActiveInvitesForUser(env.DB, userId)) {
    await revokeInvite(bot, inv);
    await db.setInviteStatus(env.DB, inv.link, 'revoked');
  }
  for (const g of (await db.getUserGroups(env.DB, userId)).filter((x) => x.level !== EXCL)) {
    try { await kickUser(bot, g.chat_id, userId); } catch (e) { console.error('kick failed', e); }
    await db.removeMember(env.DB, g.chat_id, userId);
  }
}

/** Cron: expire old links, tell users, hand seats to the next in queue. */
export async function expireInvites(bot, env) {
  const rows = await db.getExpiredActiveInvites(env.DB, nowSec());
  const levels = new Set();
  for (const inv of rows) {
    await db.setInviteStatus(env.DB, inv.link, 'expired');
    await revokeInvite(bot, inv);
    await db.logEvent(env.DB, 'expire', inv.chat_id, inv.user_id);
    await db.updateUser(env.DB, inv.user_id, { level: null });
    levels.add(inv.level);
    try {
      const lang = await db.getLang(env.DB, inv.user_id);
      await bot.api.sendMessage(inv.user_id, t(lang, 'invite_expired'));
    } catch { /* ignore */ }
  }
  for (const l of levels) await fillSeats(bot, env, l);
}

/** Cron 20:00 Tehran: DM members without a report today. */
export async function sendReminders(bot, env) {
  const today = logic.todayTehran();
  for (const g of await db.getAllLevelGroups(env.DB)) {
    const members = await db.getActiveMembers(env.DB, g.chat_id);
    const reports = await db.getReportsSince(env.DB, g.chat_id, today);
    const excuses = await db.getExcusesSince(env.DB, g.chat_id, today);
    const done = new Set([...reports, ...excuses].map((r) => r.user_id));
    const todo = members.filter((m) => !done.has(m.user_id));
    const users = await db.getUsersByIds(env.DB, todo.map((m) => m.user_id));
    for (const u of users) {
      if (!u.reminders || !u.rules_ok) continue;
      try { await bot.api.sendMessage(u.user_id, t(u.lang || 'en', 'reminder')); } catch { /* blocked */ }
    }
  }
}

export async function buildSummary(bot, env) {
  const groups = await db.getAllLevelGroups(env.DB);
  const lines = [`📊 Summary (${logic.todayTehran()})`, ''];
  if (!groups.length) lines.push('No level groups yet. Use /addgroup inside a group.');
  const qLevels = new Set();
  for (const g of groups) {
    if (g.level === EXCL) {
      lines.push(`• Exclusive – ${g.title || g.chat_id}: ${await db.countMembers(env.DB, g.chat_id)} members (no limit)`);
      continue;
    }
    const used = await usedSeats(bot, env, g.chat_id);
    const pending = await db.countActiveInvites(env.DB, g.chat_id);
    lines.push(`• ${levelLabel(g.level)} – ${g.title || g.chat_id}: ${used}/${g.capacity} seats, ${pending} pending link(s)`);
    qLevels.add(g.level);
  }
  lines.push('');
  for (const l of Object.keys(LEVELS)) {
    lines.push(`⏳ Queue ${levelLabel(l)}: ${await db.queueLength(env.DB, l)}`);
  }
  const ev = await db.countEventsSince(env.DB, nowSec() - 86400);
  lines.push('', 'Last 24h:',
    `joins ${ev.join || 0} · leaves ${ev.leave || 0} · uninvited kicks ${ev.kick_uninvited || 0} · missed-day kicks ${ev.kick_missed || 0}`,
    `links sent ${ev.invite || 0} · links expired ${ev.expire || 0}`,
    `reports today: ${await db.countReportsOnDate(env.DB, logic.todayTehran())}`,
    `📥 open support messages: ${await db.countOpenSupport(env.DB)}`);
  return lines.join('\n');
}

export async function sendAdminSummary(bot, env) {
  await notifyAdmins(bot, env, await buildSummary(bot, env));
}


/**
 * Daily (00:00 Tehran): count missed report days of the current month per member.
 * Warn at limit-2 and limit-1 (only on a day with a new miss), kick at limit.
 * Excused days don't count. Days before/at the join date don't count.
 * Skips admins and exclusive groups. Limit per group via admin panel (0 = off).
 */
export async function enforceMissedDays(bot, env) {
  const yesterday = DateTime.fromISO(logic.todayTehran()).minus({ days: 1 }).toISODate();
  const monthStart = yesterday.slice(0, 8) + '01';

  for (const g of await db.getAllLevelGroups(env.DB)) {
    if (g.level === EXCL) continue;
    const stored = await db.getState(env.DB, g.chat_id, 'max_missed');
    const limit = stored === null ? DEFAULT_MAX_MISSED : Number(stored);
    if (!limit) continue;

    let admins;
    try {
      admins = new Set((await bot.api.getChatAdministrators(g.chat_id)).map((a) => a.user.id));
    } catch (e) { console.error('enforceMissedDays admins', e); continue; }

    const members = await db.getActiveMembers(env.DB, g.chat_id);
    const reports = await db.getReportsSince(env.DB, g.chat_id, monthStart);
    const excuses = await db.getExcusesSince(env.DB, g.chat_id, monthStart);
    const done = new Set([...reports, ...excuses].map((r) => `${r.user_id}|${r.date}`));
    const users = new Map((await db.getUsersByIds(env.DB, members.map((m) => m.user_id))).map((u) => [u.user_id, u]));

    for (const m of members) {
      if (admins.has(m.user_id) || isAdminId(env, m.user_id)) continue;
      const afterJoin = DateTime.fromISO(m.joined_at).plus({ days: 1 }).toISODate();
      const start = afterJoin > monthStart ? afterJoin : monthStart;
      let missed = 0;
      for (let d = DateTime.fromISO(start); d.toISODate() <= yesterday; d = d.plus({ days: 1 })) {
        if (!done.has(`${m.user_id}|${d.toISODate()}`)) missed++;
      }
      const missedYesterday = yesterday >= start && !done.has(`${m.user_id}|${yesterday}`);
      const lang = users.get(m.user_id)?.lang || 'de';

      if (missed >= limit) {
        try { await kickUser(bot, g.chat_id, m.user_id); } catch (e) {
          await notifyAdmins(bot, env, `Could not kick ${m.user_id} (missed ${missed}) from ${g.chat_id}: ${e.description || e}`);
          continue;
        }
        await db.removeMember(env.DB, g.chat_id, m.user_id);
        await db.updateUser(env.DB, m.user_id, { level: null });
        await db.logEvent(env.DB, 'kick_missed', g.chat_id, m.user_id);
        await db.setState(env.DB, 0, `cooldown_${m.user_id}`, String(nowSec() + WEEK));
        try { await bot.api.sendMessage(m.user_id, t(lang, 'kicked_missed', { limit })); } catch { /* not started */ }
        await notifyAdmins(bot, env, `🚫 Removed ${m.username || m.user_id} from ${levelLabel(g.level)} group "${g.title || g.chat_id}" (${missed} missed days).`);
      } else if (missedYesterday && limit >= 3 && missed >= limit - 2) {
        try { await bot.api.sendMessage(m.user_id, t(lang, 'warn_missed', { n: missed, limit })); } catch { /* not started */ }
      }
    }
    await fillSeats(bot, env, g.level);
  }
}
