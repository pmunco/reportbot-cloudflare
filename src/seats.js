import { InlineKeyboard } from 'grammy';
import { DateTime } from 'luxon';
import * as db from './db.js';
import * as logic from './logic.js';
import { t } from './i18n.js';
import { APP_VERSION, RELEASE_NOTES } from './release.js';

export const LEVELS = { A2: 'A2', B1: 'B1', B2C1: 'B2 / C1' };
export const EXCL = 'EXCL';   // exclusive group: no queue / seat limit / join checks / missed-day kicks
export const levelLabel = (k) => (k === EXCL ? 'Exclusive' : LEVELS[k] || k);
export const DEFAULT_MAX_MISSED = 5;
export const LINK_TTL = 3600;          // invite link lifetime: 1 hour
export const WEEK = 7 * 24 * 3600;     // level change cooldown
export const nowSec = () => Math.floor(Date.now() / 1000);

// Mandatory announcements channel
export const ANNOUNCE_CHANNEL = '@strengerlehrerchannel';  // https://t.me/strengerlehrerchannel
export const ANNOUNCE_CHANNEL_ID = -1000000000000;  // Will be resolved at runtime via getChat

// ADMIN_ID may hold several ids separated by commas
export const adminIds = (env) =>
  [...new Set((String(env.ADMIN_ID ?? '').match(/-?\d+/g) || []).map(Number).filter(Number.isFinite))];
export const isAdminId = (env, id) => adminIds(env).includes(id);

export async function notifyAdmins(bot, env, text, options = {}) {
  for (const id of adminIds(env)) {
    try { await bot.api.sendMessage(id, text, options); } catch (e) { console.error('notifyAdmins', e); }
  }
}

// Automatic queue/missed-day kick = ban + unban (user may later request a new link).
// Manual admin bans use banChatMember directly and remain active until /unban.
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
  if (await db.isGroupMemberBanned(env.DB, g.chat_id, userId)) {
    throw new Error(`User ${userId} is manually banned from group ${g.chat_id}.`);
  }
  if (await db.groupLocked(env.DB,g.chat_id)) throw new Error('Admissions paused');
  const expire = nowSec() + LINK_TTL;
  const res = await bot.api.createChatInviteLink(g.chat_id, {
    name: `u${userId}`,
    expire_date: expire,
    member_limit: 1,
  });
  try {
    await db.addInvite(env.DB, res.invite_link, userId, g.chat_id, g.level, expire);
  } catch (e) {
    await bot.api.revokeChatInviteLink(g.chat_id, res.invite_link).catch(() => {});
    throw e;
  }
  await db.logEvent(env.DB, 'invite', g.chat_id, userId).catch(() => {});
  return res.invite_link;
}

export async function sendInvite(bot, env, userId, level, link) {
  const invite = await db.getInvite(env.DB, link);
  if (invite && (invite.status !== 'active' || invite.expires_at <= nowSec() ||
      invite.user_id !== userId || await db.groupLocked(env.DB,invite.chat_id))) throw new Error('Invite no longer available');
  if (invite && await db.isGroupMemberBanned(env.DB, invite.chat_id, userId)) {
    try { await bot.api.revokeChatInviteLink(invite.chat_id, link); } catch {}
    await db.setInviteStatus(env.DB, link, 'revoked');
    throw new Error('This user is manually banned from the invited group.');
  }
  const lang = await db.getLang(env.DB, userId);
  const previousId = Number(await db.getState(env.DB, userId, 'group_invite_message_id') || 0);
  const kb = new InlineKeyboard().url(t(lang, 'b_join', { level: levelLabel(level) }), link);
  const sent = await bot.api.sendMessage(userId, t(lang, 'invite', { level: levelLabel(level) }), { reply_markup: kb });
  if (sent?.message_id) await db.setState(env.DB, userId, 'group_invite_message_id', String(sent.message_id));
  if (previousId && previousId !== sent?.message_id) await bot.api.deleteMessage(userId, previousId).catch(() => {});
  return sent;
}

async function revokeInvite(bot, inv, status) {
  try { await bot.api.revokeChatInviteLink(inv.chat_id, inv.link); } catch { /* already gone */ }
  return status;
}

// Expiring D1 lease with an owner token. A delayed worker cannot release its successor's lease.
export async function withLock(env, name, fn, ttl = 180) {
  const now = nowSec();
  const key = `lock_${name}`;
  const token = `${now + ttl}:${crypto.randomUUID()}`;
  const r = await env.DB.prepare(
    `INSERT INTO bot_state (chat_id, key, value) VALUES (0, ?, ?)
     ON CONFLICT(chat_id,key) DO UPDATE SET value=excluded.value
     WHERE CAST(bot_state.value AS INTEGER) <= ?`
  ).bind(key, token, now).run();
  if (!r.meta.changes) return false;
  try { await fn(); } finally {
    await env.DB.prepare('DELETE FROM bot_state WHERE chat_id=0 AND key=? AND value=?').bind(key,token).run().catch(() => {});
  }
  return true;
}

/** Give free seats of a level to people waiting in the queue (FIFO). */
export async function fillSeats(bot, env, level) {
  if (!(await db.peekQueue(env.DB, level))) return;
  await withLock(env, `fill_${level}`, () => fillSeatsLocked(bot, env, level));
}

async function fillSeatsLocked(bot, env, level) {
  const groups = await db.getLevelGroups(env.DB, level);
  for (const g of groups) {
    if (await db.groupLocked(env.DB,g.chat_id)) continue;
    if (typeof bot.api.getChat === 'function') {
      try {
        const target = await bot.api.getChat(g.chat_id);
        if (!['group', 'supergroup'].includes(target?.type)) {
          await db.removeGroupRegistration(env.DB, g.chat_id);
          continue;
        }
      } catch (e) {
        console.warn('Skipping unverified seat destination', g.chat_id, e?.description || e?.message || e);
        continue;
      }
    }
    let free = await freeSeats(bot, env, g);
    while (free > 0) {
      const next = await db.peekQueueForGroup(env.DB, level, g.chat_id);
      // This group may have no eligible queued users because they are all
      // manually banned here. Continue to the next group at the same level.
      if (!next) break;
      // A manual group ban is permanent until an admin uses /unban. Skip banned users
      // for this destination without blocking other eligible users in the same queue.

      let link;
      try {
        link = await createInviteFor(bot, env, g, next.user_id);
      } catch (e) {
        console.error('createInvite failed', e);
        await notifyAdmins(bot, env,
          `⚠️ Cannot create invite links in "${levelLabel(level)}" group ${g.chat_id}. ` +
          `Make the bot admin with "Invite users" permission.\n${e.description || e}`);
        break;   // try the next group of this level
      }

      try {
        await sendInvite(bot, env, next.user_id, level, link);
        await db.removeFromQueue(env.DB, next.user_id);
        free--;
      } catch (e) {
        // Preserve the queue and current membership on a transient API failure.
        await db.setInviteStatus(env.DB, link, 'revoked');
        await revokeInvite(bot, { chat_id: g.chat_id, link });
        if (e.error_code === 403) {
          await db.removeFromQueue(env.DB, next.user_id);
          await clearUnjoinedLevel(env.DB, next.user_id, level);
        } else {
          console.error('Invite delivery will retry', e.description || e.message);
          break;
        }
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
export async function canRequestLevel(env, userId, level) {
  const candidateGroups = await db.getLevelGroups(env.DB, level);
  if (!candidateGroups.length) return { allowed: false, reason: 'unavailable' };
  const banned = await Promise.all(candidateGroups.map((g) =>
    db.isGroupMemberBanned(env.DB, g.chat_id, userId)
  ));
  if (banned.every(Boolean)) return { allowed: false, reason: 'banned' };
  return { allowed: true, reason: null };
}

export async function requestSeat(bot, env, userId, level) {
  if (await db.isBotAccessBanned(env.DB, userId)) return { status: 'banned', level };
  const cd = await cooldownDays(env, userId);
  if (cd) return { status: 'cooldown', days: cd };
  const mem = await db.getUserGroups(env.DB, userId);
  if (mem.some((g) => g.level === level)) return { status: 'member', level };

  const eligibility = await canRequestLevel(env, userId, level);
  if (!eligibility.allowed) return { status: eligibility.reason, level };

  const q = await db.getQueueRow(env.DB, userId);
  if (q && q.level !== level) return { status: 'pending', level: q.level };
  if (q) return { status: 'queued', level: q.level, pos: await db.queuePosition(env.DB, userId), already: true };

  const invs = await db.getActiveInvitesForUser(env.DB, userId);
  for (const invite of invs) {
    if (invite.level !== level) return { status: 'pending', level: invite.level };
    if (await db.isGroupMemberBanned(env.DB, invite.chat_id, userId)) {
      await revokeInvite(bot, invite);
      await db.setInviteStatus(env.DB, invite.link, 'revoked');
    } else {
      await sendInvite(bot, env, userId, invite.level, invite.link);
      return { status: 'invited', level: invite.level };
    }
  }

  // Current members retain their old level until the new invitation is consumed.
  await env.DB.batch([
    env.DB.prepare('INSERT OR IGNORE INTO queue(user_id,level,joined_at) VALUES (?,?,?)').bind(userId,level,nowSec()),
    env.DB.prepare(`UPDATE users SET level=? WHERE user_id=? AND level IS NULL
      AND EXISTS(SELECT 1 FROM queue WHERE user_id=? AND level=?)`).bind(level,userId,userId,level),
  ]);
  await fillSeats(bot, env, level);

  if ((await db.getActiveInvitesForUser(env.DB, userId)).length) return { status: 'invited', level };
  const pos = await db.queuePosition(env.DB, userId);
  return pos ? { status: 'queued', level, pos } : { status: 'unavailable', level };
}

/** Remove user from queue, revoke links, kick from level groups. */
export async function cancelUserSeat(bot, env, userId) {
  await db.removeFromQueue(env.DB, userId);
  for (const inv of await db.getActiveInvitesForUser(env.DB, userId)) {
    await revokeInvite(bot, inv);
    await db.setInviteStatus(env.DB, inv.link, 'revoked');
  }
  const inviteMessageId = Number(await db.getState(env.DB, userId, 'group_invite_message_id') || 0);
  if (inviteMessageId) await bot.api.deleteMessage(userId, inviteMessageId).catch(() => {});
  await db.delState(env.DB, userId, 'group_invite_message_id');
  for (const g of (await db.getUserGroups(env.DB, userId)).filter((x) => x.level !== EXCL)) {
    try { await kickUser(bot, g.chat_id, userId); } catch (e) { console.error('kick failed', e); }
    await db.removeMember(env.DB, g.chat_id, userId);
  }
}

async function clearUnjoinedLevel(DB, id, level) {
  await DB.prepare(`UPDATE users SET level=NULL WHERE user_id=? AND level=?
    AND NOT EXISTS(SELECT 1 FROM members m JOIN level_groups g ON m.chat_id=g.chat_id WHERE m.user_id=? AND g.level!='EXCL')`)
    .bind(id,level,id).run();
}

/** Cron: expire old links, tell users, hand seats to the next in queue. */
export async function expireInvites(bot, env) {
  const rows = await db.getExpiredActiveInvites(env.DB, nowSec());
  const levels = new Set();
  for (const inv of rows) {
    const expired = await env.DB.prepare("UPDATE invites SET status='expired' WHERE link=? AND status='active'").bind(inv.link).run();
    if (!expired.meta.changes) continue;
    await revokeInvite(bot, inv);
    await db.logEvent(env.DB, 'expire', inv.chat_id, inv.user_id);
    const inside = (await db.getUserGroups(env.DB, inv.user_id)).some((g) => g.level === inv.level);
    if (!inside) await clearUnjoinedLevel(env.DB, inv.user_id, inv.level);
    const inviteMessageId = Number(await db.getState(env.DB, inv.user_id, 'group_invite_message_id') || 0);
    if (inviteMessageId) await bot.api.deleteMessage(inv.user_id, inviteMessageId).catch(() => {});
    await db.delState(env.DB, inv.user_id, 'group_invite_message_id');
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
    if (typeof bot.api.getChat === 'function') {
      try {
        const target = await bot.api.getChat(g.chat_id);
        if (!['group', 'supergroup'].includes(target?.type)) {
          await db.removeGroupRegistration(env.DB, g.chat_id);
          continue;
        }
      } catch (e) {
        console.warn('Skipping reminders for unverified chat', g.chat_id, e?.description || e?.message || e);
        continue;
      }
    }
    const members = await db.getActiveMembers(env.DB, g.chat_id);
    const reports = await db.getReportsSince(env.DB, g.chat_id, today);
    const excuses = await db.getExcusesSince(env.DB, g.chat_id, today);
    const done = new Set([...reports, ...excuses].map((r) => r.user_id));
    const todo = members.filter((m) => !done.has(m.user_id));
    const users = await db.getUsersByIds(env.DB, todo.map((m) => m.user_id));
    for (const u of users) {
      if (!u.reminders || !u.rules_ok) continue;
      try {
        const previousId = Number(await db.getState(env.DB, u.user_id, 'reminder_message_id') || 0);
        if (previousId) await bot.api.deleteMessage(u.user_id, previousId).catch(() => {});
        const sent = await bot.api.sendMessage(u.user_id, t(u.lang || 'en', 'reminder'));
        await db.setState(env.DB, u.user_id, 'reminder_message_id', String(sent.message_id));
      } catch { /* blocked */ }
    }
  }
}

/** At 00:00 Tehran remove the previous evening's reminder from every private chat. */
export async function clearPreviousDayReminders(bot, env) {
  let after = 0;
  while (true) {
    const entries = await db.getStateEntriesByKey(env.DB, 'reminder_message_id', after, 100);
    if (!entries.length) break;
    for (const entry of entries) {
      const chatId = Number(entry.chat_id);
      const messageId = Number(entry.value);
      if (Number.isSafeInteger(chatId) && Number.isSafeInteger(messageId)) {
        await bot.api.deleteMessage(chatId, messageId).catch(() => {});
      }
    }
    await db.deleteStateEntriesByKey(env.DB, 'reminder_message_id', entries.map(entry => entry.chat_id));
    after = Math.max(after, ...entries.map(entry => Number(entry.chat_id)));
    if (entries.length < 100) break;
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
  if (typeof env.WEBHOOK_SECRET !== 'string' || !/^[A-Za-z0-9_-]{1,256}$/.test(env.WEBHOOK_SECRET)) {
    lines.push('', '🚫 WEBHOOK_SECRET is missing or invalid: POST webhook updates are rejected until a valid Telegram secret token is configured. See README → Security.');
  }
  return lines.join('\n');
}

export async function sendAdminSummary(bot, env) {
  await notifyAdmins(bot, env, await buildSummary(bot, env));
}


/**
 * Daily (00:00 Tehran): count missed report days of the current month per member.
 * Warn at limit-2 and limit-1 (only on a day with a new miss), kick at limit.
 * Excused days don't count. Days before the join date don't count (same as the ⚪️ in the grid).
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
      const start = m.joined_at > monthStart ? m.joined_at : monthStart;   // days before joining don't count
      let missed = 0;
      for (let d = DateTime.fromISO(start); d.toISODate() <= yesterday; d = d.plus({ days: 1 })) {
        if (!done.has(`${m.user_id}|${d.toISODate()}`)) missed++;
      }
      const missedOnLastDay = yesterday >= start && !done.has(`${m.user_id}|${yesterday}`);   // the day just ended
      const lang = users.get(m.user_id)?.lang || 'de';

      if (missed >= limit) {
        const memberUser = users.get(m.user_id);
        const displayName = memberUser?.first_name || memberUser?.username || m.username || `User ${m.user_id}`;
        const mention = `<a href="tg://user?id=${Number(m.user_id)}">${String(displayName).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</a> (ID <code>${Number(m.user_id)}</code>)`;
        try { await kickUser(bot, g.chat_id, m.user_id); } catch (e) {
          await notifyAdmins(bot, env, `⚠️ Could not kick ${mention} (missed ${missed}) from group <code>${g.chat_id}</code>: ${String(e.description || e).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}`, { parse_mode: 'HTML' });
          continue;
        }
        await db.removeMember(env.DB, g.chat_id, m.user_id);
        await db.updateUser(env.DB, m.user_id, { level: null });
        await db.logEvent(env.DB, 'kick_missed', g.chat_id, m.user_id);
        await db.setState(env.DB, 0, `cooldown_${m.user_id}`, String(nowSec() + WEEK));
        try { await bot.api.sendMessage(m.user_id, t(lang, 'kicked_missed', { limit })); } catch { /* not started */ }
        await notifyAdmins(bot, env, `🚫 Removed ${mention} from ${String(levelLabel(g.level)).replace(/</g, '&lt;')} group "${String(g.title || g.chat_id).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}" (${missed} missed days).`, { parse_mode: 'HTML' });
      } else if (missedOnLastDay && limit >= 3 && missed >= limit - 2) {
        try { await bot.api.sendMessage(m.user_id, t(lang, 'warn_missed', { n: missed, limit })); } catch { /* not started */ }
      }
    }
    await fillSeats(bot, env, g.level);
  }
}


/** User leaves the queue or cancels an unused invite link; freed seats go to the next person. */
export async function releaseWaiting(bot, env, userId) {
  const q = await db.getQueueRow(env.DB, userId);
  const invs = await db.getActiveInvitesForUser(env.DB, userId);
  await db.removeFromQueue(env.DB, userId);
  for (const inv of invs) {
    await revokeInvite(bot, inv);
    await db.setInviteStatus(env.DB, inv.link, 'revoked');
  }
  const level = q?.level || invs[0]?.level;
  if (level) await clearUnjoinedLevel(env.DB, userId, level);
  const levels = new Set([q?.level, ...invs.map((i) => i.level)].filter(Boolean));
  for (const l of levels) await fillSeats(bot, env, l);
}

/**
 * Delivers a running broadcast in small batches (cron, every minute) so it
 * stays inside Cloudflare's per-invocation request limit.
 */
const BROADCAST_BATCH = 18;
export async function broadcastTick(bot, env) {
  const job = await db.getRunningBroadcast(env.DB);
  if (!job) return;
  // Never send an "everyone" broadcast to the admin accounts that initiated it.
  const users = await db.getUsersAfter(env.DB, job.last_user_id, BROADCAST_BATCH, adminIds(env));
  let sent = 0, failed = 0, last = job.last_user_id, rateLimited = false;

  // Keep delivery sequential. With Promise.all(), a 429 in the middle of a
  // chunk could leave later recipients already delivered but beyond the saved
  // cursor; the next cron tick would then send those messages twice.
  for (const user of users) {
    try {
      await bot.api.sendMessage(user.user_id, job.text);
      sent++;
      last = user.user_id;
    } catch (e) {
      if (e?.error_code === 429) {
        rateLimited = true;
        break; // Retry this recipient on the next cron tick.
      }
      failed++;
      last = user.user_id;
    }
  }

  const done = !rateLimited && users.length < BROADCAST_BATCH;
  await db.updateBroadcast(env.DB, job.id, last, sent, failed, done ? 'done' : 'running');
  if (done && job.admin_id) {
    const fin = await db.getBroadcast(env.DB, job.id);
    try {
      const sentMessage = await bot.api.sendMessage(job.admin_id,
        `✅ Broadcast #${job.id} finished.\nDelivered: ${fin.sent} · Failed: ${fin.failed} (blocked the bot) · Total: ${fin.total}`);
      await db.scheduleMessageDeletion(env.DB, job.admin_id, sentMessage.message_id, nowSec() + 30, 'timer');
    } catch { /* ignore */ }
  }
}

/** Deliver a queued broadcast to one or more registered groups. Bot API sends
 * are intentionally used: the Persian/Arabic user-message filter never applies
 * to these admin-authored outbound messages.
 */
const GROUP_BROADCAST_BATCH = 18;
export async function groupBroadcastTick(bot, env, job=null, limit=GROUP_BROADCAST_BATCH) {
  job ??= await db.getRunningGroupBroadcast(env.DB);
  if (!job || job.retry_at > nowSec()) return;
  const chats = JSON.parse(job.chat_ids);
  let next = job.last_index || 0;
  const end = Math.min(chats.length, next + limit);
  // Checkpoint each group so a slow request can't lose the entire batch.
  const deadline = Date.now() + 14000;
  while (next < end && Date.now() < deadline) {
    let failed = 0;
    try {
      await bot.api.sendMessage(Number(chats[next]),job.text,{disable_web_page_preview:true},AbortSignal.timeout(7000));
    } catch (e) {
      const code=Number(e?.error_code || 0);
      if (code===429 || code>=500 || !code) {
        const retry = Math.max(1,Number(e?.parameters?.retry_after)||60);
        await db.updateGroupBroadcast(env.DB,job.id,next,0,0,'running',nowSec()+retry);
        return;
      }
      failed=1;
    }
    next++;
    await db.updateGroupBroadcast(env.DB,job.id,next,1-failed,failed,next===chats.length?'done':'running');
  }
  if (!chats.length) await db.updateGroupBroadcast(env.DB,job.id,0,0,0,'done');
  if (next===chats.length && job.admin_id) {
    const fin=await db.getGroupBroadcast(env.DB,job.id);
    try {
      const sent=await bot.api.sendMessage(job.admin_id,
        `✅ Group broadcast #${job.id} · ${fin.sent} delivered · ${fin.failed} failed`);
      await db.scheduleMessageDeletion(env.DB, job.admin_id,sent.message_id,nowSec()+30,'timer');
    } catch { /* A missing receipt must never restart delivery. */ }
  }
}

// Start a bounded batch in the confirmed webhook. Cron continues the same FIFO queue.
export async function startGroupDelivery(bot,env) {
  return withLock(env,'delivery',()=>groupBroadcastTick(bot,env,null,6),45);
}

/**
 * Detect a new Worker version, create its editable Persian channel draft, and
 * privately remind each admin to review/post it. The draft is never published
 * automatically. The per-admin state key makes reminders idempotent across cron ticks.
 */
async function ensureDeploymentNotice(bot, env) {
  const workerVersion = String(env.CF_VERSION_METADATA?.id || '').trim();
  if (!workerVersion) return;
  // A settings-only redeploy must not announce the same application release twice.
  const key = 'release_once_' + APP_VERSION;
  let prior = await db.getState(env.DB,0,key);
  // The earlier Windows packages used patch labels for this same release.
  // Import the existing notice once, including a delivery still in progress.
  if (!prior && APP_VERSION === '3.1') {
    for (const patch of [0, 1]) {
      const previous = await db.getState(env.DB,0,key+'.'+patch);
      if (previous) prior = previous;
      if (prior?.startsWith('done:')) break;
    }
    if (prior) await db.setState(env.DB,0,key,prior);
  }
  if (prior?.startsWith('done:')) return;
  const versionId = prior || workerVersion;
  if (!prior) await db.setState(env.DB,0,key,versionId);

  const existing = await db.getDeploymentNotice(env.DB, versionId);
  if (!existing) {
    const total = await db.countUsers(env.DB, adminIds(env));
    await db.createDeploymentNotice(env.DB, versionId, total);
  }

  const versionLabel = `v${String(APP_VERSION).replace(/^v/i, '')}`;
  const slugPart = versionId.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 100) || versionLabel.replace(/[^A-Za-z0-9_-]/g, '');
  const slug = `release-${slugPart}`;
  const escapeHtml = value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const notes = String(RELEASE_NOTES || 'بهبودها و رفع اشکال‌های نسخه جدید.').split(/\r?\n/)
    .map(line => line.trim()).filter(Boolean)
    .map(line => line.startsWith('•') ? escapeHtml(line) : `• ${escapeHtml(line)}`).join('\n');
  const releaseText = `<b>🚀 به‌روزرسانی Strenger Lehrer | نسخه ${escapeHtml(versionLabel)}</b>\n\n${notes}\n\n<i>📦 نسخه ربات: ${escapeHtml(versionLabel)}</i>`;
  const draft = await db.createAnnouncementDraft(env.DB, {
    slug,
    title: `🚀 Changelog ${versionLabel}`,
    text: releaseText,
    provider: 'deployment changelog',
    created_at: nowSec() * 1000,
    updated_at: nowSec() * 1000,
  });

  if (draft.status==='posted' || draft.channel_message_id) {
    await db.setState(env.DB,0,key,'done:'+versionId);
    return;
  }
  if (draft.status!=='draft') return;
  let retry=false;
  const keyboard = new InlineKeyboard().text('📝 Review release draft', `a:annopen:${draft.id}`);
  for (const adminId of adminIds(env)) {
    const reminderKey = `release_admin_notice_${versionId}_${adminId}`;
    const claimed = await db.claimState(env.DB, 0, reminderKey, `sending:${nowSec()}`, 180);
    if (!claimed) {
      if ((await db.getState(env.DB,0,reminderKey))?.startsWith('sending:')) retry=true;
      continue;
    }
    try {
      const sent = await bot.api.sendMessage(adminId,
        `🚀 <b>Strenger Lehrer ${versionLabel} deployed</b>`,
        { parse_mode: 'HTML', reply_markup: keyboard });
      await db.setState(env.DB, 0, reminderKey, String(sent?.message_id || 'sent'));
    } catch (e) {
      retry=true;
      await db.delState(env.DB, 0, reminderKey).catch(() => {});
      console.error('release draft admin reminder failed', adminId, e?.description || e?.message || e);
    }
  }
  if (!retry) await db.setState(env.DB,0,key,'done:'+versionId);
}

async function deploymentNoticeBatch(bot, env, job) {
  const users = await db.getUsersAfterWithLang(env.DB, job.last_user_id, 5, adminIds(env));
  let sent = 0, failed = 0, last = job.last_user_id, rateLimited = false;
  for (let i = 0; i < users.length && !rateLimited; i += 10) {
    const chunk = users.slice(i, i + 10);
    const results = await Promise.all(chunk.map(async user => {
      const lang = ['fa', 'en', 'de'].includes(user.lang) ? user.lang : 'en';
      const claimKey = `deployment_user_notice_${job.version_id}_${user.user_id}`;
      const claimed = await db.claimState(env.DB, 0, claimKey, `sending:${nowSec()}`, 180);
      if (!claimed) {
        const existing = await db.getState(env.DB, 0, claimKey);
        return existing && !String(existing).startsWith('sending:') ? 'ok' : 'skip';
      }
      try {
        const previousNotice = Number(await db.getState(env.DB, user.user_id, 'deployment_notice_message_id') || 0);
        if (previousNotice) await bot.api.deleteMessage(user.user_id, previousNotice).catch(() => {});
        const sentMessage = await bot.api.sendMessage(user.user_id, t(lang, 'deployment_update', { version: `v${String(APP_VERSION).replace(/^v/i, '')}` }));
        await db.setState(env.DB, user.user_id, 'deployment_notice_message_id', String(sentMessage.message_id));
        await db.setState(env.DB, 0, claimKey, String(sentMessage.message_id));
        return 'ok';
      } catch (e) {
        await db.delState(env.DB, 0, claimKey).catch(() => {});
        return e?.error_code === 429 ? 'rate' : 'fail';
      }
    }));
    for (let k = 0; k < chunk.length; k++) {
      if (results[k] === 'rate' || results[k] === 'skip') { rateLimited = true; break; }
      results[k] === 'ok' ? sent++ : failed++;
      last = chunk[k].user_id;
    }
  }
  const done = !rateLimited && users.length < 5;
  await db.updateDeploymentNotice(env.DB, job.version_id, last, sent, failed, done ? 'done' : 'running');
}

// One cron batch at a time. Reserve alternate minutes for waiting private work.
export async function deliveryTick(bot, env) {
  return withLock(env, 'delivery', async () => {
    await ensureDeploymentNotice(bot,env);
    const group = await db.getRunningGroupBroadcast(env.DB);
    const ready = group && group.retry_at<=nowSec();
    if (ready && Math.floor(nowSec()/60)%2===0) return groupBroadcastTick(bot,env,group);
    const update = await db.getRunningDeploymentNotice(env.DB);
    if (update) return deploymentNoticeBatch(bot,env,update);
    if (await db.getRunningBroadcast(env.DB)) return broadcastTick(bot,env);
    if (ready) return groupBroadcastTick(bot,env,group);
  },960);
}

/**
 * One-time migration: reports from the last 30 days that were hashed the old (ASCII-only) way
 * are re-hashed a few at a time, so copy detection keeps working across the update.
 */
export async function rehashTick(env) {
  const since = DateTime.now().setZone(logic.TEHRAN).minus({ days: 31 }).toISODate();
  const rows = await db.getOldHashReports(env.DB, since, 20);
  for (const r of rows) await db.setReportHash(env.DB, r.id, logic.textHash(r.text));
}

/** Create a Bot for cron jobs (honours API_ROOT like the webhook bot). */
export function cronBot(Bot, env) {
  return new Bot(env.BOT_TOKEN, env.API_ROOT ? { client: { apiRoot: env.API_ROOT } } : undefined);
}
