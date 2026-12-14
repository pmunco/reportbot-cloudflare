import { todayTehran } from './logic.js';
/**
 * Database functions for D1
 */

export async function initDb(db) {
  // D1 databases should be initialized via wrangler d1 execute
  // This is a no-op in production
}

export async function registerGroup(db, chatId, title) {
  await db.prepare(
    'INSERT OR REPLACE INTO groups (chat_id, title) VALUES (?, ?)'
  ).bind(chatId, title).run();
}

export async function getGroups(db) {
  const result = await db.prepare('SELECT chat_id, title FROM groups').all();
  return result.results || [];
}

/** Remove a chat that Telegram confirms is not a group/supergroup. Historical reports are retained. */
export async function removeGroupRegistration(db, chatId) {
  await db.batch([
    db.prepare('DELETE FROM level_groups WHERE chat_id = ?').bind(chatId),
    db.prepare('DELETE FROM members WHERE chat_id = ?').bind(chatId),
    db.prepare('DELETE FROM groups WHERE chat_id = ?').bind(chatId),
  ]);
}

export async function addMember(db, chatId, userId, username, joinedAt, firstName = null) {
  await db.prepare(
    `INSERT INTO members (chat_id, user_id, username, joined_at, first_name, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(chat_id, user_id) DO UPDATE SET username = excluded.username,
       first_name = COALESCE(excluded.first_name, members.first_name), last_seen_at = excluded.last_seen_at`
  ).bind(chatId, userId, username, joinedAt, firstName, Math.floor(Date.now() / 1000)).run();
}

/** Refresh active membership at most once per day so the two-year inactive-member cleanup does not remove active learners. */
export async function touchMemberLastSeen(db, chatId, userId, now = Math.floor(Date.now() / 1000)) {
  const timestamp = Number(now);
  const result = await db.prepare(
    `UPDATE members SET last_seen_at = ?
     WHERE chat_id = ? AND user_id = ?
       AND (last_seen_at IS NULL OR last_seen_at < ?)`
  ).bind(timestamp, Number(chatId), Number(userId), timestamp - 86400).run();
  return Number(result?.meta?.changes || 0) > 0;
}

export async function getActiveMembers(db, chatId) {
  const result = await db.prepare(
    `SELECT m.user_id, COALESCE(m.first_name, u.first_name, m.username) AS username,
       COALESCE(m.first_name, u.first_name) AS first_name, m.joined_at
     FROM members m LEFT JOIN users u ON u.user_id = m.user_id WHERE m.chat_id = ?`
  ).bind(chatId).all();
  return result.results || [];
}

export async function getReportByMessageId(db, chatId, messageId) {
  return db.prepare(
    'SELECT * FROM reports WHERE chat_id = ? AND message_id = ? AND valid = 1 ORDER BY id DESC LIMIT 1'
  ).bind(chatId, messageId).first();
}

export async function saveReport(db, chatId, userId, date, text, textHash, createdAt, themeBonus = 0, messageId = null) {
  const key = `${chatId}:${userId}:${date}`;
  const statements = [
    db.prepare('DELETE FROM reports WHERE chat_id=? AND user_id=? AND date=? AND valid=0').bind(chatId,userId,date),
    db.prepare('INSERT INTO reports (chat_id,user_id,date,text,text_hash,created_at,valid,theme_bonus,message_id) VALUES (?,?,?,?,?,?,1,?,?)')
      .bind(chatId,userId,date,text,textHash,createdAt,themeBonus,messageId),
    db.prepare(`INSERT OR IGNORE INTO points_ledger(event_key,user_id,amount,reason,earned_day)
      SELECT ?,user_id,1,'report',date FROM reports WHERE chat_id=? AND user_id=? AND date=? AND valid=1
      AND message_id IS ?`).bind('report:'+key,chatId,userId,date,messageId),
    db.prepare(`INSERT OR IGNORE INTO points_ledger(event_key,user_id,amount,reason,earned_day)
      SELECT ?,user_id,theme_bonus,'theme',date FROM reports
      WHERE chat_id=? AND user_id=? AND date=? AND valid=1 AND theme_bonus>0`).bind('theme:'+key,chatId,userId,date),
    db.prepare('UPDATE members SET last_seen_at=? WHERE chat_id=? AND user_id=?')
      .bind(Math.floor(Date.now()/1000),chatId,userId),
  ];
  const [, result] = await db.batch(statements);
  return result.meta.changes > 0;
}

/**
 * Is this text already used in the last days? Counts every member's reports (also invalidated
 * ones, so flagged text can't simply be resubmitted) but NOT the member's own valid report of
 * today (that is "already reported today", not a copy).
 */
export async function isCopy(db, chatId, textHash, since, userId, today) {
  const result = await db.prepare(
    `SELECT 1 FROM reports
     WHERE chat_id = ? AND text_hash = ? AND date >= ?
       AND NOT (user_id = ? AND date = ? AND valid = 1)
     LIMIT 1`
  ).bind(chatId, textHash, since, userId, today).first();
  return !!result;
}

export async function findReportId(db, chatId, userId, date) {
  const result = await db.prepare(
    'SELECT id FROM reports WHERE chat_id = ? AND user_id = ? AND date = ? AND valid = 1'
  ).bind(chatId, userId, date).first();
  return result?.id || null;
}

/** Most recent valid report of today, or (if none) of yesterday – covers reviews just after midnight. */
export async function findRecentReportId(db, chatId, userId, today, yesterday) {
  const result = await db.prepare(
    'SELECT id FROM reports WHERE chat_id = ? AND user_id = ? AND date IN (?, ?) AND valid = 1 ORDER BY date DESC LIMIT 1'
  ).bind(chatId, userId, today, yesterday).first();
  return result?.id || null;
}

/** Reports still hashed the old (ASCII-only) way, inside the copy-detection window. */
export async function getOldHashReports(db, since, limit) {
  const r = await db.prepare(
    "SELECT id, text FROM reports WHERE date >= ? AND text_hash NOT LIKE 'u%' LIMIT ?"
  ).bind(since, limit).all();
  return r.results || [];
}

export async function setReportHash(db, id, hash) {
  await db.prepare('UPDATE reports SET text_hash = ? WHERE id = ?').bind(hash, id).run();
}

export async function addFlag(db, reportId, flaggerId) {
  const result = await db.prepare(
    'INSERT OR IGNORE INTO flags (report_id, flagger_id) VALUES (?, ?)'
  ).bind(reportId, flaggerId).run();
  
  const added = result.meta.changes > 0;
  
  const countResult = await db.prepare(
    'SELECT COUNT(*) as count FROM flags WHERE report_id = ?'
  ).bind(reportId).first();
  
  return { added, count: countResult.count };
}

export async function invalidateReport(db, reportId) {
  await db.prepare(
    'UPDATE reports SET valid = 0 WHERE id = ?'
  ).bind(reportId).run();
}

export async function getReportsSince(db, chatId, since) {
  const result = await db.prepare(
    'SELECT user_id, date FROM reports WHERE chat_id = ? AND date >= ? AND valid = 1'
  ).bind(chatId, since).all();
  return result.results || [];
}

export async function getExcusesSince(db, chatId, since) {
  const result = await db.prepare(
    'SELECT user_id, date FROM excuses WHERE chat_id = ? AND date >= ?'
  ).bind(chatId, since).all();
  return result.results || [];
}

export async function deleteOldReports(db, before) {
  await db.prepare(
    'DELETE FROM reports WHERE date < ?'
  ).bind(before).run();
}

// ===================== v2 additions =====================

export async function addExcuse(db, chatId, userId, date) {
  await db.prepare(
    'INSERT OR IGNORE INTO excuses (chat_id, user_id, date) VALUES (?, ?, ?)'
  ).bind(chatId, userId, date).run();
}

export async function removeMember(db, chatId, userId) {
  await db.prepare('DELETE FROM members WHERE chat_id = ? AND user_id = ?').bind(chatId, userId).run();
}

export async function countMembers(db, chatId) {
  const r = await db.prepare('SELECT COUNT(*) c FROM members WHERE chat_id = ?').bind(chatId).first();
  return r?.c || 0;
}

export async function getMembersPage(db, chatId, limit, offset) {
  const r = await db.prepare(
    'SELECT user_id, username FROM members WHERE chat_id = ? ORDER BY username COLLATE NOCASE LIMIT ? OFFSET ?'
  ).bind(chatId, limit, offset).all();
  return r.results || [];
}

// ---- settings ----
export async function getSettings(db, chatId) {
  const r = await db.prepare('SELECT char_limit FROM settings WHERE chat_id = ?').bind(chatId).first();
  return r?.char_limit || 300;
}

export async function setCharLimit(db, chatId, limit) {
  await db.prepare(
    `INSERT INTO settings (chat_id, char_limit) VALUES (?, ?)
     ON CONFLICT(chat_id) DO UPDATE SET char_limit = excluded.char_limit`
  ).bind(chatId, limit).run();
}

// ---- users (private chat) ----
export async function upsertUser(db, id, username, firstName) {
  await db.prepare(
    `INSERT INTO users (user_id, username, first_name, created_at, last_active_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET username = excluded.username, first_name = excluded.first_name,
       last_active_at = excluded.last_active_at`
  ).bind(id, username, firstName, new Date().toISOString(), Math.floor(Date.now() / 1000)).run();
}

export async function getUser(db, id) {
  return await db.prepare('SELECT * FROM users WHERE user_id = ?').bind(id).first();
}

export async function getLang(db, id) {
  const u = await getUser(db, id);
  return u?.lang || 'en';
}

/** German UI users choose Persian or English separately; other UI languages translate into themselves. */
export async function getTranslationLang(db, id) {
  const user = await getUser(db, id);
  if (!user) return 'en';
  if (user.lang === 'de') return ['fa', 'en'].includes(user.translation_lang) ? user.translation_lang : null;
  return user.lang === 'fa' ? 'fa' : 'en';
}

const USER_COLS = new Set(['lang', 'translation_lang', 'rules_ok', 'consent_version', 'consented_at', 'consent_withdrawn_at', 'last_active_at', 'level', 'last_level_change', 'reminders']);
export async function updateUser(db, id, fields) {
  const keys = Object.keys(fields).filter((k) => USER_COLS.has(k));
  if (!keys.length) return;
  await db.prepare(
    `UPDATE users SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE user_id = ?`
  ).bind(...keys.map((k) => fields[k]), id).run();
}

export async function getUsersByIds(db, ids) {
  if (!ids.length) return [];
  const ph = ids.map(() => '?').join(',');
  const r = await db.prepare(`SELECT * FROM users WHERE user_id IN (${ph})`).bind(...ids).all();
  return r.results || [];
}

// ---- level groups ----
export async function addLevelGroup(db, chatId, level) {
  await db.prepare(
    `INSERT INTO level_groups (chat_id, level, capacity, created_at) VALUES (?, ?, 10, ?)
     ON CONFLICT(chat_id) DO UPDATE SET level = excluded.level`
  ).bind(chatId, level, new Date().toISOString()).run();
}

export async function getLevelGroup(db, chatId) {
  return await db.prepare('SELECT * FROM level_groups WHERE chat_id = ?').bind(chatId).first();
}

export async function getLevelGroups(db, level) {
  const r = await db.prepare(
    'SELECT * FROM level_groups WHERE level = ? ORDER BY created_at, chat_id'
  ).bind(level).all();
  return r.results || [];
}

export async function getAllLevelGroups(db) {
  const r = await db.prepare(
    `SELECT lg.*, g.title FROM level_groups lg
     LEFT JOIN groups g ON g.chat_id = lg.chat_id
     ORDER BY lg.level, lg.created_at`
  ).all();
  return r.results || [];
}

/** Only explicitly registered learning groups are valid daily-report destinations. */
export async function getDailyReportGroups(db) {
  const r = await db.prepare(
    `SELECT lg.*, g.title FROM level_groups lg
     LEFT JOIN groups g ON g.chat_id = lg.chat_id
     WHERE lg.level IN ('A2', 'B1', 'B2C1', 'EXCL')
     ORDER BY lg.level, lg.created_at`
  ).all();
  return r.results || [];
}

export async function removeLevelGroup(db, chatId) {
  await db.prepare('DELETE FROM level_groups WHERE chat_id = ?').bind(chatId).run();
}

export async function getUserGroups(db, userId) {
  const r = await db.prepare(
    `SELECT lg.* FROM members m JOIN level_groups lg ON lg.chat_id = m.chat_id WHERE m.user_id = ?
     ORDER BY (lg.level = 'EXCL'), lg.created_at, lg.chat_id`
  ).bind(userId).all();
  return r.results || [];
}

// ---- queue ----
export async function enqueue(db, userId, level, ts) {
  await db.prepare('INSERT OR IGNORE INTO queue (user_id, level, joined_at) VALUES (?, ?, ?)')
    .bind(userId, level, ts).run();
}

export async function getQueueRow(db, userId) {
  return await db.prepare('SELECT * FROM queue WHERE user_id = ?').bind(userId).first();
}

export async function queuePosition(db, userId) {
  const r = await db.prepare(
    `SELECT COUNT(*) c FROM queue
     WHERE level = (SELECT level FROM queue WHERE user_id = ?)
       AND (joined_at, user_id) <= (SELECT joined_at, user_id FROM queue WHERE user_id = ?)`
  ).bind(userId, userId).first();
  return r?.c || 0;
}

export async function peekQueue(db, level) {
  return await db.prepare('SELECT * FROM queue WHERE level = ? ORDER BY joined_at, user_id LIMIT 1').bind(level).first();
}

export async function peekQueueForGroup(db, level, chatId) {
  return db.prepare(
    `SELECT q.* FROM queue q
     WHERE q.level = ?
       AND NOT EXISTS (
         SELECT 1 FROM group_bans b
         WHERE b.chat_id = ? AND b.user_id = q.user_id AND b.is_active = 1
       )
     AND NOT EXISTS (SELECT 1 FROM bot_access_bans b WHERE b.user_id=q.user_id AND b.is_active=1)
       AND NOT EXISTS (SELECT 1 FROM invites i WHERE i.user_id=q.user_id AND i.status='active')
     ORDER BY q.joined_at, q.user_id LIMIT 1`
  ).bind(level, chatId).first();
}

export async function removeFromQueue(db, userId) {
  await db.prepare('DELETE FROM queue WHERE user_id = ?').bind(userId).run();
}

export async function queueLength(db, level) {
  const r = await db.prepare('SELECT COUNT(*) c FROM queue WHERE level = ?').bind(level).first();
  return r?.c || 0;
}

// ---- invites ----
export async function addInvite(db, link, userId, chatId, level, expiresAt) {
  await db.prepare(
    'INSERT INTO invites (link, user_id, chat_id, level, expires_at, status) VALUES (?, ?, ?, ?, ?, \'active\')'
  ).bind(link, userId, chatId, level, expiresAt).run();
}

export async function getInvite(db, link) {
  return await db.prepare('SELECT * FROM invites WHERE link = ?').bind(link).first();
}

export async function getActiveInvitesForUser(db, userId) {
  const r = await db.prepare(
    'SELECT * FROM invites WHERE user_id = ? AND status = \'active\''
  ).bind(userId).all();
  return r.results || [];
}

export async function getActiveInvitesForUserInChat(db, userId, chatId) {
  const r = await db.prepare(
    "SELECT * FROM invites WHERE user_id = ? AND chat_id = ? AND status = 'active'"
  ).bind(userId, chatId).all();
  return r.results || [];
}

// Global bot-access bans are separate from AI-only and per-group bans.
export async function setBotAccessBan(db, userId, adminId, reason = 'admin') {
  await db.prepare(
    `INSERT INTO bot_access_bans (user_id, banned_by, reason, created_at, is_active, unbanned_by, unbanned_at)
     VALUES (?, ?, ?, ?, 1, NULL, NULL)
     ON CONFLICT(user_id) DO UPDATE SET banned_by = excluded.banned_by,
       reason = excluded.reason, created_at = excluded.created_at, is_active = 1,
       unbanned_by = NULL, unbanned_at = NULL`
  ).bind(Number(userId), Number(adminId) || 0, String(reason || 'admin').slice(0, 300), Math.floor(Date.now() / 1000)).run();
}

export async function clearBotAccessBan(db, userId, adminId) {
  const r = await db.prepare(
    'UPDATE bot_access_bans SET is_active = 0, unbanned_by = ?, unbanned_at = ? WHERE user_id = ? AND is_active = 1'
  ).bind(Number(adminId) || 0, Math.floor(Date.now() / 1000), Number(userId)).run();
  return Number(r?.meta?.changes || 0) > 0;
}

export async function isBotAccessBanned(db, userId) {
  return Boolean(await db.prepare(
    'SELECT 1 AS banned FROM bot_access_bans WHERE user_id = ? AND is_active = 1'
  ).bind(Number(userId)).first());
}

export async function getBotAccessBan(db, userId) {
  return db.prepare('SELECT * FROM bot_access_bans WHERE user_id = ? AND is_active = 1').bind(Number(userId)).first();
}

export async function getActiveBotAccessBans(db, limit = 100) {
  const r = await db.prepare(
    'SELECT * FROM bot_access_bans WHERE is_active = 1 ORDER BY created_at DESC LIMIT ?'
  ).bind(Math.max(1, Math.min(500, Number(limit) || 100))).all();
  return r.results || [];
}

export async function getActiveGroupBansForUser(db, userId, reason = null) {
  const r = reason == null
    ? await db.prepare('SELECT * FROM group_bans WHERE user_id = ? AND is_active = 1 ORDER BY chat_id').bind(Number(userId)).all()
    : await db.prepare('SELECT * FROM group_bans WHERE user_id = ? AND is_active = 1 AND reason = ? ORDER BY chat_id').bind(Number(userId), String(reason)).all();
  return r.results || [];
}

// Manual group bans are durable and distinct from automatic temporary kicks.
export async function banGroupMember(db, chatId, userId, adminId, reason = 'manual') {
  await db.prepare(
    `INSERT INTO group_bans (chat_id, user_id, banned_by, reason, created_at, is_active, unbanned_by, unbanned_at)
     VALUES (?, ?, ?, ?, ?, 1, NULL, NULL)
     ON CONFLICT(chat_id, user_id) DO UPDATE SET
       banned_by = excluded.banned_by, reason = excluded.reason, created_at = excluded.created_at,
       is_active = 1, unbanned_by = NULL, unbanned_at = NULL`
  ).bind(chatId, userId, adminId, String(reason || 'manual').slice(0, 300), Math.floor(Date.now() / 1000)).run();
}

export async function unbanGroupMember(db, chatId, userId, adminId) {
  const r = await db.prepare(
    `UPDATE group_bans SET is_active = 0, unbanned_by = ?, unbanned_at = ?
     WHERE chat_id = ? AND user_id = ? AND is_active = 1`
  ).bind(adminId, Math.floor(Date.now() / 1000), chatId, userId).run();
  return Number(r?.meta?.changes || 0) > 0;
}

export async function isGroupMemberBanned(db, chatId, userId) {
  const row = await db.prepare(
    'SELECT 1 AS banned FROM group_bans WHERE chat_id = ? AND user_id = ? AND is_active = 1'
  ).bind(chatId, userId).first();
  return Boolean(row);
}

export async function getGroupBan(db, chatId, userId) {
  return db.prepare('SELECT * FROM group_bans WHERE chat_id = ? AND user_id = ?').bind(chatId, userId).first();
}

export async function countActiveInvites(db, chatId) {
  const r = await db.prepare(
    'SELECT COUNT(*) c FROM invites WHERE chat_id = ? AND status = \'active\''
  ).bind(chatId).first();
  return r?.c || 0;
}

export async function setInviteStatus(db, link, status) {
  await db.prepare('UPDATE invites SET status = ? WHERE link = ?').bind(status, link).run();
}

export async function getExpiredActiveInvites(db, now) {
  const r = await db.prepare(
    'SELECT * FROM invites WHERE status = \'active\' AND expires_at < ?'
  ).bind(now).all();
  return r.results || [];
}

// ---- state / events ----
export async function getState(db, chatId, key) {
  const r = await db.prepare('SELECT value FROM bot_state WHERE chat_id = ? AND key = ?').bind(chatId, key).first();
  return r?.value ?? null;
}

export async function getReleaseReminderStates(db, adminId) {
  const r = await db.prepare(
    "SELECT key, value FROM bot_state WHERE chat_id = 0 AND key GLOB ? AND value GLOB '[0-9]*'"
  ).bind(`release_admin_notice_*_${Number(adminId)}`).all();
  return r.results || [];
}

export async function setState(db, chatId, key, value) {
  await db.prepare(
    `INSERT INTO bot_state (chat_id, key, value) VALUES (?, ?, ?)
     ON CONFLICT(chat_id, key) DO UPDATE SET value = excluded.value`
  ).bind(chatId, key, value).run();
}

/**
 * Atomically reserves a bounded amount from a daily AI quota.
 * The reservation is intentionally not refunded after a failed provider call:
 * provider-side rate limits may count failed requests too, and conservative
 * accounting prevents concurrent requests from exceeding the free allowance.
 */
export async function reserveAiQuota(db, key, amount, limit) {
  const quotaKey = String(key || '').trim();
  const units = Math.max(1, Math.ceil(Number(amount) || 0));
  const maximum = Math.max(0, Math.floor(Number(limit) || 0));
  if (!quotaKey || units > maximum) return { allowed: false, used: null };

  const result = await db.prepare(
    `INSERT INTO bot_state (chat_id, key, value) VALUES (0, ?, ?)
     ON CONFLICT(chat_id, key) DO UPDATE
       SET value = CAST(CAST(bot_state.value AS INTEGER) + ? AS INTEGER)
       WHERE CAST(bot_state.value AS INTEGER) + ? <= ?
     RETURNING CAST(value AS INTEGER) AS used`
  ).bind(quotaKey, String(units), units, units, maximum).first();

  return result
    ? { allowed: true, used: Number(result.used) }
    : { allowed: false, used: null };
}

// The eligibility subquery reads the pre-write counters for every bucket.
// A single SQLite statement can reserve all limits together or none of them.
export async function reserveAiBuckets(DB, buckets) {
  if (!buckets.length || buckets.some(b=>!Number.isSafeInteger(b.amount) || b.amount<=0 ||
      !Number.isSafeInteger(b.limit) || b.limit<=0) || new Set(buckets.map(b=>b.key)).size!==buckets.length) {
    throw new Error('Invalid quota limits');
  }
  const input = JSON.stringify(buckets);
  const cte = `WITH needed(k,amount,cap,label) AS (
    SELECT json_extract(value,'$.key'),json_extract(value,'$.amount'),json_extract(value,'$.limit'),json_extract(value,'$.suffix')
    FROM json_each(?)
  ), denied AS (
    SELECT label FROM needed n LEFT JOIN bot_state b ON b.chat_id=0 AND b.key=n.k
    WHERE CAST(COALESCE(b.value,'0') AS INTEGER)+n.amount>n.cap
  ) `;
  const rows = await DB.prepare(cte+`INSERT INTO bot_state(chat_id,key,value)
    SELECT 0,k,CAST(amount AS TEXT) FROM needed WHERE NOT EXISTS(SELECT 1 FROM denied)
    ON CONFLICT(chat_id,key) DO UPDATE SET value=CAST(bot_state.value AS INTEGER)+CAST(excluded.value AS INTEGER)
    RETURNING key`).bind(input).all();
  if (rows.results.length===buckets.length) return null;
  const blocked = await DB.prepare(cte+'SELECT label FROM denied LIMIT 1').bind(input).first();
  return blocked?.label || 'quota';
}

/** Remove yesterday's and older temporary AI quota buckets after the UTC day rolls over. */
export async function pruneAiQuotaState(db, currentUtcDate = new Date().toISOString().slice(0, 10)) {
  const date = String(currentUtcDate);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Invalid AI quota cleanup date');
  return db.prepare(
    "DELETE FROM bot_state WHERE chat_id = 0 AND key GLOB 'ai_quota:*' AND instr(key, ?) = 0"
  ).bind(date).run();
}

/** Atomically claim a one-time state key. Returns false when another invocation already claimed it. */
export async function claimState(db, chatId, key, value = 'claimed', staleAfterSeconds = 0) {
  const id = Number(chatId), stateKey = String(key), stateValue = String(value);
  const r = await db.prepare(
    'INSERT OR IGNORE INTO bot_state (chat_id, key, value) VALUES (?, ?, ?)'
  ).bind(id, stateKey, stateValue).run();
  if (Number(r?.meta?.changes || 0) > 0) return true;
  if (!(Number(staleAfterSeconds) > 0)) return false;
  const previous = await getState(db, id, stateKey);
  const match = String(previous || '').match(/^sending:(\d+)$/);
  if (!match || Math.floor(Date.now() / 1000) - Number(match[1]) < Number(staleAfterSeconds)) return false;
  const replaced = await db.prepare(
    'UPDATE bot_state SET value = ? WHERE chat_id = ? AND key = ? AND value = ?'
  ).bind(stateValue, id, stateKey, previous).run();
  return Number(replaced?.meta?.changes || 0) > 0;
}

export async function logEvent(db, type, chatId, userId) {
  await db.prepare('INSERT INTO events (ts, type, chat_id, user_id) VALUES (?, ?, ?, ?)')
    .bind(Math.floor(Date.now() / 1000), type, chatId ?? null, userId ?? null).run();
}

/** Durable product analytics. Purged after two years by daily cleanup. */
export async function logAnalyticsEvent(db, eventName, details = {}) {
  const r = await db.prepare(
    'INSERT INTO analytics_events (event_name, user_id, chat_id, properties, created_at) VALUES (?, ?, ?, ?, ?)'
  ).bind(String(eventName || 'unknown').slice(0, 100), details.userId ?? null, details.chatId ?? null,
    JSON.stringify(details.properties || {}), Number(details.createdAt) || Math.floor(Date.now() / 1000)).run();
  return r.meta.last_row_id;
}

export async function getAnalyticsEvents(db, limit = 1000, beforeId = null) {
  const safeLimit = Math.max(1, Math.min(10000, Number(limit) || 1000));
  const r = beforeId == null
    ? await db.prepare('SELECT * FROM analytics_events ORDER BY id DESC LIMIT ?').bind(safeLimit).all()
    : await db.prepare('SELECT * FROM analytics_events WHERE id < ? ORDER BY id DESC LIMIT ?').bind(Number(beforeId), safeLimit).all();
  return r.results || [];
}

export async function countEventsSince(db, ts) {
  const r = await db.prepare('SELECT type, COUNT(*) c FROM events WHERE ts >= ? GROUP BY type').bind(ts).all();
  const out = {};
  for (const row of r.results || []) out[row.type] = row.c;
  return out;
}

export async function deleteOldEvents(db, before) {
  await db.prepare('DELETE FROM events WHERE ts < ?').bind(before).run();
}

export async function countReportsOnDate(db, date) {
  const r = await db.prepare(
    `SELECT COUNT(*) c FROM reports WHERE date = ? AND valid = 1
     AND chat_id IN (SELECT chat_id FROM level_groups)`
  ).bind(date).first();
  return r?.c || 0;
}

/** Register group + member in ONE database round trip. */
export async function touchMember(db, chatId, title, userId, username, joinedAt, firstName = null) {
  const now = Math.floor(Date.now() / 1000);
  await db.batch([
    db.prepare('INSERT OR REPLACE INTO groups (chat_id, title) VALUES (?, ?)').bind(chatId, title),
    db.prepare(
      `INSERT INTO members (chat_id, user_id, username, joined_at, first_name, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(chat_id, user_id) DO UPDATE SET username = excluded.username,
         first_name = COALESCE(excluded.first_name, members.first_name), last_seen_at = excluded.last_seen_at`
    ).bind(chatId, userId, username, joinedAt, firstName, now),
    db.prepare(
      `INSERT INTO users (user_id, username, first_name, created_at, last_active_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET username = excluded.username, first_name = excluded.first_name,
         last_active_at = excluded.last_active_at`
    ).bind(userId, username, firstName, new Date().toISOString(), now),
  ]);
}

// ---- state delete ----
export async function delState(db, chatId, key) {
  await db.prepare('DELETE FROM bot_state WHERE chat_id = ? AND key = ?').bind(chatId, key).run();
}

// ---- temporary message cleanup ----
export async function scheduleMessageDeletion(db, chatId, messageId, deleteAt, trigger = 'timer') {
  await db.prepare(
    `INSERT INTO message_cleanup (chat_id, message_id, delete_at, trigger, created_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(chat_id, message_id) DO UPDATE SET
       delete_at = excluded.delete_at, trigger = excluded.trigger`
  ).bind(Number(chatId), Number(messageId), Number(deleteAt) || 0, trigger,
    Math.floor(Date.now() / 1000)).run();
}

export async function getMessageDeletionsForChat(db, chatId, now, includeNextAction = false, limit = 100) {
  const r = await db.prepare(
    `SELECT * FROM message_cleanup
     WHERE chat_id = ? AND ( (trigger = 'timer' AND delete_at <= ?) OR (? = 1) )
     ORDER BY id LIMIT ?`
  ).bind(Number(chatId), Number(now), includeNextAction ? 1 : 0, Number(limit)).all();
  return r.results || [];
}

export async function getDueMessageDeletions(db, now, limit = 200) {
  const r = await db.prepare(
    `SELECT * FROM message_cleanup WHERE trigger = 'timer' AND delete_at <= ?
     ORDER BY delete_at, id LIMIT ?`
  ).bind(Number(now), Number(limit)).all();
  return r.results || [];
}

export async function deleteMessageDeletion(db, id) {
  await db.prepare('DELETE FROM message_cleanup WHERE id = ?').bind(Number(id)).run();
}

export async function deleteMessageDeletionByMessage(db, chatId, messageId) {
  await db.prepare('DELETE FROM message_cleanup WHERE chat_id = ? AND message_id = ?')
    .bind(Number(chatId), Number(messageId)).run();
}

export async function getStateEntriesByKey(db, key, afterChatId = 0, limit = 100) {
  const r = await db.prepare(
    'SELECT chat_id, value FROM bot_state WHERE key = ? AND chat_id > ? ORDER BY chat_id LIMIT ?'
  ).bind(String(key), Number(afterChatId), Number(limit)).all();
  return r.results || [];
}

export async function deleteStateEntriesByKey(db, key, chatIds) {
  const ids = [...new Set((chatIds || []).map(Number).filter(Number.isSafeInteger))];
  if (!ids.length) return;
  await db.batch(ids.map(chatId =>
    db.prepare('DELETE FROM bot_state WHERE chat_id = ? AND key = ?').bind(chatId, String(key))
  ));
}

// ---- support inbox ----
export async function addSupportMessage(db, user, text, ts) {
  const r = await db.prepare(
    "INSERT INTO support_messages (user_id, username, first_name, text, created_at, status) VALUES (?, ?, ?, ?, ?, 'open')"
  ).bind(user.user_id, user.username ?? null, user.first_name ?? null, text, ts).run();
  return r.meta.last_row_id;
}

export async function getSupportMessage(db, id) {
  return await db.prepare('SELECT * FROM support_messages WHERE id = ?').bind(id).first();
}

export async function listOpenSupport(db, limit = 8) {
  const r = await db.prepare(
    "SELECT * FROM support_messages WHERE status = 'open' ORDER BY id DESC LIMIT ?"
  ).bind(limit).all();
  return r.results || [];
}

export async function countOpenSupport(db) {
  const r = await db.prepare("SELECT COUNT(*) c FROM support_messages WHERE status = 'open'").first();
  return r?.c || 0;
}

export async function setSupportStatus(db, id, status) {
  await db.prepare('UPDATE support_messages SET status = ? WHERE id = ?').bind(status, id).run();
}

export async function countRecentSupport(db, userId, since) {
  const r = await db.prepare(
    'SELECT COUNT(*) c FROM support_messages WHERE user_id = ? AND created_at >= ?'
  ).bind(userId, since).first();
  return r?.c || 0;
}

// ---- users / broadcasts ----
export async function countUsers(db, excludeIds = []) {
  const ids = [...new Set((excludeIds || []).map(Number).filter(Number.isSafeInteger))];
  const where = ids.length ? ` WHERE user_id NOT IN (${ids.map(() => '?').join(',')})` : '';
  const r = await db.prepare(`SELECT COUNT(*) c FROM users WHERE NOT EXISTS (SELECT 1 FROM bot_access_bans b WHERE b.user_id=users.user_id AND b.is_active=1)${where.replace(' WHERE ', ' AND ')}`).bind(...ids).first();
  return r?.c || 0;
}

export async function createBroadcast(db, text, adminId, total) {
  const r = await db.prepare(
    "INSERT INTO broadcasts (text, admin_id, created_at, status, total) VALUES (?, ?, ?, 'running', ?)"
  ).bind(text, adminId, Math.floor(Date.now() / 1000), total).run();
  return r.meta.last_row_id;
}

export async function getRunningBroadcast(db) {
  return await db.prepare("SELECT * FROM broadcasts WHERE status = 'running' ORDER BY id LIMIT 1").first();
}

export async function getUsersAfter(db, afterId, limit, excludeIds = []) {
  const ids = [...new Set((excludeIds || []).map(Number).filter(Number.isSafeInteger))];
  const exclusion = ids.length ? ` AND user_id NOT IN (${ids.map(() => '?').join(',')})` : '';
  const r = await db.prepare(
    `SELECT user_id FROM users WHERE user_id > ? AND NOT EXISTS (SELECT 1 FROM bot_access_bans b WHERE b.user_id=users.user_id AND b.is_active=1)${exclusion} ORDER BY user_id LIMIT ?`
  ).bind(afterId, ...ids, limit).all();
  return r.results || [];
}

export async function getUsersAfterWithLang(db, afterId, limit, excludeIds = []) {
  const ids = [...new Set((excludeIds || []).map(Number).filter(Number.isSafeInteger))];
  const exclusion = ids.length ? ` AND user_id NOT IN (${ids.map(() => '?').join(',')})` : '';
  const r = await db.prepare(
    `SELECT user_id, lang FROM users WHERE user_id > ? AND NOT EXISTS (SELECT 1 FROM bot_access_bans b WHERE b.user_id=users.user_id AND b.is_active=1)${exclusion} ORDER BY user_id LIMIT ?`
  ).bind(afterId, ...ids, limit).all();
  return r.results || [];
}

export async function updateBroadcast(db, id, lastUserId, sentInc, failedInc, status) {
  await db.prepare(
    'UPDATE broadcasts SET last_user_id = ?, sent = sent + ?, failed = failed + ?, status = ? WHERE id = ?'
  ).bind(lastUserId, sentInc, failedInc, status, id).run();
}

export async function getBroadcast(db, id) {
  return await db.prepare('SELECT * FROM broadcasts WHERE id = ?').bind(id).first();
}

// ---- v2.3: group broadcasts ----
export async function createGroupBroadcast(db, text, chatIds, adminId, total) {
  const r = await db.prepare(
    `INSERT INTO group_broadcasts (text, chat_ids, admin_id, created_at, status, total)
     VALUES (?, ?, ?, ?, 'running', ?)`
  ).bind(text, JSON.stringify(chatIds), adminId, Math.floor(Date.now() / 1000), total).run();
  return r.meta.last_row_id;
}

// A stale preview or a double tap cannot enqueue a second copy.
export async function queueGroupDraft(db, admin, raw, draft, ids) {
  const key = 'group_bcast_draft_' + admin;
  const [created] = await db.batch([
    db.prepare(`INSERT INTO group_broadcasts(text,chat_ids,admin_id,created_at,status,total)
      SELECT ?,?,?,?,'running',? FROM bot_state WHERE chat_id=0 AND key=? AND value=?`)
      .bind(draft.text,JSON.stringify(ids),admin,Math.floor(Date.now()/1000),ids.length,key,raw),
    db.prepare('DELETE FROM bot_state WHERE chat_id=0 AND key=? AND value=?').bind(key,raw),
  ]);
  return created.meta.changes ? created.meta.last_row_id : null;
}

export async function getRunningGroupBroadcast(db) {
  return db.prepare("SELECT * FROM group_broadcasts WHERE status = 'running' ORDER BY id LIMIT 1").first();
}

export async function updateGroupBroadcast(db, id, lastIndex, sentInc, failedInc, status, retryAt=0) {
  await db.prepare(
    'UPDATE group_broadcasts SET last_index = ?, sent = sent + ?, failed = failed + ?, status = ?, retry_at = ? WHERE id = ?'
  ).bind(lastIndex, sentInc, failedInc, status, retryAt, id).run();
}

export async function getGroupBroadcast(db, id) {
  return db.prepare('SELECT * FROM group_broadcasts WHERE id = ?').bind(id).first();
}

// ---- v2.3: deployment update notifications ----
export async function createDeploymentNotice(db, versionId, total) {
  await db.prepare(
    `INSERT OR IGNORE INTO deployment_notices
     (version_id, created_at, last_user_id, total, sent, failed, status)
     VALUES (?, ?, 0, ?, 0, 0, 'running')`
  ).bind(String(versionId), Math.floor(Date.now() / 1000), total).run();
  return getDeploymentNotice(db, versionId);
}

export async function getDeploymentNotice(db, versionId) {
  return db.prepare('SELECT * FROM deployment_notices WHERE version_id = ?').bind(String(versionId)).first();
}

export async function getRunningDeploymentNotice(db) {
  return db.prepare("SELECT * FROM deployment_notices WHERE status = 'running' ORDER BY created_at, version_id LIMIT 1").first();
}

export async function updateDeploymentNotice(db, versionId, lastUserId, sentInc, failedInc, status) {
  await db.prepare(
    'UPDATE deployment_notices SET last_user_id = ?, sent = sent + ?, failed = failed + ?, status = ? WHERE version_id = ?'
  ).bind(lastUserId, sentInc, failedInc, status, String(versionId)).run();
}

// ---- v2.3: editable channel announcement drafts ----
export async function listAnnouncementDrafts(db, limit = 10) {
  const r = await db.prepare(
    `SELECT * FROM announcement_drafts
     WHERE status = 'posting'
        OR id IN (
          SELECT id FROM announcement_drafts
          WHERE status != 'posting' ORDER BY id DESC LIMIT ?
        )
     ORDER BY id DESC`
  ).bind(Math.max(1, Math.min(10, Number(limit) || 10))).all();
  return r.results || [];
}

export async function getAnnouncementDraft(db, id) {
  return db.prepare('SELECT * FROM announcement_drafts WHERE id = ?').bind(Number(id)).first();
}

export async function createAnnouncementDraft(db, draft) {
  await db.prepare(
    `INSERT INTO announcement_drafts
     (slug, title, text, status, provider, created_at, updated_at)
     VALUES (?, ?, ?, 'draft', ?, ?, ?)
     ON CONFLICT(slug) DO NOTHING`
  ).bind(draft.slug, draft.title, draft.text, draft.provider || null, draft.created_at || Date.now(), draft.updated_at || Date.now()).run();
  const row = await db.prepare('SELECT * FROM announcement_drafts WHERE slug = ?').bind(draft.slug).first();
  await db.prepare(
    `DELETE FROM announcement_drafts
     WHERE status != 'posting'
       AND id NOT IN (
         SELECT id FROM announcement_drafts
         WHERE status != 'posting' ORDER BY id DESC LIMIT 10
       )`
  ).run();
  return row;
}

export async function relabelAnnouncementDraft(db, id, title, text) {
  const result = await db.prepare(
    `UPDATE announcement_drafts SET title = ?, text = ?, updated_at = ?
     WHERE id = ? AND status != 'posting'`
  ).bind(String(title), String(text), Date.now(), Number(id)).run();
  return Number(result?.meta?.changes || 0) > 0;
}

export async function deleteAnnouncementDraft(db, id) {
  const result = await db.prepare(
    `DELETE FROM announcement_drafts WHERE id = ? AND status != 'posting'`
  ).bind(Number(id)).run();
  return Number(result?.meta?.changes || 0) > 0;
}

export async function updateAnnouncementDraft(db, id, text, provider = null) {
  await db.prepare(
    `UPDATE announcement_drafts SET text = ?, provider = COALESCE(?, provider),
     status = CASE WHEN status = 'posted' THEN 'draft' ELSE status END,
     updated_at = ? WHERE id = ?`
  ).bind(text, provider, Date.now(), Number(id)).run();
  return getAnnouncementDraft(db, id);
}

export async function recoverStaleAnnouncementPosts(db, olderThanMs = 120000) {
  await db.prepare(
    `UPDATE announcement_drafts SET status = 'draft', updated_at = ?
     WHERE status = 'posting' AND updated_at < ?`
  ).bind(Date.now(), Date.now() - Math.max(30000, Number(olderThanMs) || 120000)).run();
}

export async function markAnnouncementPosting(db, id) {
  const r = await db.prepare(
    `UPDATE announcement_drafts SET status = 'posting', updated_at = ?
     WHERE id = ? AND status IN ('draft', 'posted')`
  ).bind(Date.now(), Number(id)).run();
  return r.meta.changes > 0;
}

export async function markAnnouncementPosted(db, id, messageId) {
  await db.prepare(
    `UPDATE announcement_drafts SET status = 'posted', channel_message_id = ?,
     posted_at = ?, updated_at = ? WHERE id = ?`
  ).bind(Number(messageId), Date.now(), Date.now(), Number(id)).run();
  return getAnnouncementDraft(db, id);
}

export async function restoreAnnouncementDraft(db, id) {
  await db.prepare(
    "UPDATE announcement_drafts SET status = 'draft', updated_at = ? WHERE id = ? AND status = 'posting'"
  ).bind(Date.now(), Number(id)).run();
}

// ---- v9: AI report drafts, dictionary quizzes, themes ----
export async function getUserGroup(db, userId) {
  return db.prepare(
    `SELECT lg.*, g.title FROM members m
     JOIN level_groups lg ON lg.chat_id = m.chat_id
     LEFT JOIN groups g ON g.chat_id = m.chat_id
     WHERE m.user_id = ? ORDER BY (lg.level = 'EXCL'), lg.created_at, lg.chat_id LIMIT 1`
  ).bind(userId).first();
}

export async function getUserReports(db, chatId, userId, since) {
  const r = await db.prepare(
    'SELECT user_id, date FROM reports WHERE chat_id = ? AND user_id = ? AND date >= ? AND valid = 1'
  ).bind(chatId, userId, since).all();
  return r.results || [];
}

export async function getUserExcuses(db, chatId, userId, since) {
  const r = await db.prepare(
    'SELECT user_id, date FROM excuses WHERE chat_id = ? AND user_id = ? AND date >= ?'
  ).bind(chatId, userId, since).all();
  return r.results || [];
}

export async function getDraft(db, userId) {
  return db.prepare('SELECT * FROM report_drafts WHERE user_id = ?').bind(userId).first();
}

export async function saveDraft(db, draft) {
  await db.prepare(
    `INSERT INTO report_drafts (user_id, chat_id, date, original, revised, feedback, related, stage, created_at, updated_at, explanations, vocabulary, translation)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET chat_id=excluded.chat_id, date=excluded.date,
       original=excluded.original, revised=excluded.revised, feedback=excluded.feedback,
       related=excluded.related, stage=excluded.stage, updated_at=excluded.updated_at,
       explanations=excluded.explanations, vocabulary=excluded.vocabulary,
       translation=excluded.translation`
  ).bind(draft.user_id, draft.chat_id, draft.date, draft.original, draft.revised, draft.feedback || '',
    draft.related || 0, draft.stage || 'preview', draft.created_at, draft.updated_at,
    draft.explanations || '[]', draft.vocabulary || '[]', draft.translation || '').run();
}

export async function setDraftStage(db, userId, stage) {
  await db.prepare('UPDATE report_drafts SET stage = ?, updated_at = ? WHERE user_id = ?')
    .bind(stage, Math.floor(Date.now() / 1000), userId).run();
}

export async function deleteDraft(db, userId) {
  await db.prepare('DELETE FROM report_drafts WHERE user_id = ?').bind(userId).run();
}

export async function addDictionarySuggestion(db, userId, translation, ts, status = 'pending') {
  const r = await db.prepare(
    `INSERT INTO dictionary_suggestions
     (user_id, word, meaning_fa, meaning_en, meaning_de, wrong_fa, wrong_en, wrong_de, created_at, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(userId, translation.word, translation.fa, translation.en, translation.de,
    JSON.stringify(translation.wrong_fa), JSON.stringify(translation.wrong_en), JSON.stringify(translation.wrong_de), ts, status).run();
  return r.meta.last_row_id;
}

export async function getDictionarySuggestion(db, id) {
  return db.prepare('SELECT * FROM dictionary_suggestions WHERE id = ?').bind(id).first();
}

export async function listDictionarySuggestions(db, status = 'pending', limit = 8) {
  const r = await db.prepare('SELECT * FROM dictionary_suggestions WHERE status = ? ORDER BY id LIMIT ?')
    .bind(status, limit).all();
  return r.results || [];
}

export async function countDictionarySuggestions(db, status = 'pending') {
  return (await db.prepare('SELECT COUNT(*) c FROM dictionary_suggestions WHERE status = ?').bind(status).first())?.c || 0;
}

export async function countPendingDictionary(db) {
  return countDictionarySuggestions(db, 'pending');
}

export async function getPendingDictionary(db, limit, offset) {
  const r = await db.prepare('SELECT * FROM dictionary_suggestions WHERE status = ? ORDER BY id LIMIT ? OFFSET ?')
    .bind('pending', limit, offset).all();
  return r.results || [];
}

export async function updateDictionaryStatus(db, id, status) {
  const r = await db.prepare("UPDATE dictionary_suggestions SET status = ? WHERE id = ? AND status='pending'").bind(status, id).run();
  return !!r.meta.changes;
}

export async function updateDictionarySuggestion(db, id, translation) {
  const result = await db.prepare(
    `UPDATE dictionary_suggestions
       SET word = ?, meaning_fa = ?, meaning_en = ?, meaning_de = ?,
           wrong_fa = ?, wrong_en = ?, wrong_de = ?
     WHERE id = ? AND status = 'pending'`
  ).bind(
    String(translation.word || '').slice(0, 120),
    String(translation.fa || '').slice(0, 300),
    String(translation.en || '').slice(0, 300),
    String(translation.de || '').slice(0, 300),
    JSON.stringify(translation.wrong_fa || []),
    JSON.stringify(translation.wrong_en || []),
    JSON.stringify(translation.wrong_de || []),
    Number(id)
  ).run();
  return Number(result?.meta?.changes || 0) > 0;
}

export async function getQuizDailyLimit(db) {
  const r = await db.prepare('SELECT value FROM bot_state WHERE chat_id = 0 AND key = ?').bind('quiz_daily_limit').first();
  return r?.value ? Number(r.value) : 1;
}

export async function setQuizDailyLimit(db, limit) {
  await db.prepare(
    `INSERT INTO bot_state (chat_id, key, value) VALUES (0, 'quiz_daily_limit', ?)
     ON CONFLICT(chat_id, key) DO UPDATE SET value = excluded.value`
  ).bind(String(limit)).run();
}

export async function setDictionaryStatus(db, id, status) {
  await db.prepare('UPDATE dictionary_suggestions SET status = ? WHERE id = ?').bind(status, id).run();
}

export async function addQuizQuestion(db, question) {
  const r = await db.prepare(
    `INSERT INTO quiz_questions (suggestion_id, user_id, word, correct, options, lang, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).bind(question.suggestion_id, question.user_id, question.word, question.correct,
    JSON.stringify(question.options), question.lang, question.created_at).run();
  return r.meta.last_row_id;
}

export async function getQuizQuestion(db, id) {
  return db.prepare('SELECT * FROM quiz_questions WHERE id = ?').bind(id).first();
}

export async function getPendingQuiz(db, userId) {
  return db.prepare("SELECT * FROM quiz_questions WHERE user_id = ? AND status = 'pending' ORDER BY id LIMIT 1")
    .bind(userId).first();
}

export async function getRandomApprovedWord(db) {
  return db.prepare("SELECT * FROM dictionary_suggestions WHERE status = 'approved' ORDER BY RANDOM() LIMIT 1").first();
}

export async function answerQuiz(db, id, userId, selected, correct, ts) {
  const [result] = await db.batch([
    db.prepare(`INSERT INTO quiz_answers (question_id,user_id,selected,correct,created_at)
      VALUES (?,?,?,?,?) ON CONFLICT(question_id) DO NOTHING`).bind(id,userId,selected,correct?1:0,ts),
    db.prepare("UPDATE quiz_questions SET status='answered' WHERE id=? AND user_id=?").bind(id,userId),
    db.prepare(`INSERT OR IGNORE INTO points_ledger(event_key,user_id,amount,reason,earned_day)
      SELECT ?,?,1,'vocabulary',? FROM quiz_answers WHERE question_id=? AND user_id=? AND correct=1`)
      .bind('vocab:'+id,userId,todayTehran(),id,userId),
  ]);
  return result.meta.changes > 0;
}

export async function countQuizAnswersToday(db, userId, date) {
  // Use Tehran timezone for day boundary (same as logic.todayTehran())
  // Convert date string (YYYY-MM-DD) to start/end unix timestamps in Tehran time
  const { DateTime } = await import('luxon');
  const startOfDay = DateTime.fromISO(date, { zone: 'Asia/Tehran' }).startOf('day').toSeconds();
  const endOfDay = DateTime.fromISO(date, { zone: 'Asia/Tehran' }).endOf('day').toSeconds();
  return (await db.prepare(
    'SELECT COUNT(*) c FROM quiz_answers WHERE user_id = ? AND created_at >= ? AND created_at < ?'
  ).bind(userId, startOfDay, endOfDay).first())?.c || 0;
}

export async function getQuizStats(db, userId) {
  return db.prepare(
    'SELECT COUNT(*) total, COALESCE(SUM(correct), 0) correct FROM quiz_answers WHERE user_id = ?'
  ).bind(userId).first();
}

export async function getTheme(db, chatId, date) {
  return db.prepare('SELECT * FROM themes WHERE chat_id = ? AND date = ? AND NOT EXISTS (SELECT 1 FROM bot_state WHERE chat_id=themes.chat_id AND key=\'themes_disabled\' AND value=\'1\')').bind(chatId, date).first();
}

export async function saveTheme(db, chatId, date, theme, prompt, ts) {
  await db.prepare(
    `INSERT INTO themes (chat_id, date, theme, prompt, created_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(chat_id) DO UPDATE SET date=excluded.date, theme=excluded.theme, prompt=excluded.prompt, created_at=excluded.created_at`
  ).bind(chatId, date, theme, prompt, ts).run();
}

// ==================== FAQ (v2.1) ====================

export async function getFAQ(db) {
  const existing = await getState(db, 0, 'faq_data');
  return existing ? JSON.parse(existing) : [];
}

export async function setFAQ(db, faqArray) {
  await setState(db, 0, 'faq_data', JSON.stringify(faqArray));
}

export async function addFAQEntry(db, question, answer, lang = 'fa') {
  const faq = await getFAQ(db);
  faq.push({ question, answer, lang, created_at: Date.now() });
  await setFAQ(db, faq);
}

export async function updateFAQEntry(db, index, question, answer, lang) {
  const faq = await getFAQ(db);
  if (index >= 0 && index < faq.length) {
    faq[index] = { question, answer, lang, updated_at: Date.now() };
    await setFAQ(db, faq);
  }
}

export async function deleteFAQEntry(db, index) {
  const faq = await getFAQ(db);
  if (index >= 0 && index < faq.length) {
    faq.splice(index, 1);
    await setFAQ(db, faq);
  }
}

// ==================== Groq Abuse Detection (v2.1) ====================

export async function logGroqAbuse(db, userId, userMessage, botResponse, reason) {
  const key = 'groq_abuse_log';
  const existing = await getState(db, 0, key);
  const logs = existing ? JSON.parse(existing) : [];
  logs.unshift({
    user_id: userId,
    user_message: userMessage.slice(0, 500),
    bot_response: botResponse?.slice(0, 500) || '',
    reason,
    timestamp: Date.now()
  });
  if (logs.length > 100) logs.pop();
  await setState(db, 0, key, JSON.stringify(logs));
}

export async function getGroqAbuseLogs(db, limit = 20) {
  const existing = await getState(db, 0, 'groq_abuse_log');
  const logs = existing ? JSON.parse(existing) : [];
  return logs.slice(0, limit);
}

export async function isGroqBanned(db, userId) {
  const existing = await getState(db, 0, 'groq_banned_users');
  const banned = existing ? JSON.parse(existing) : [];
  return banned.includes(userId);
}

export async function banGroqUser(db, userId) {
  const existing = await getState(db, 0, 'groq_banned_users');
  const banned = existing ? JSON.parse(existing) : [];
  if (!banned.includes(userId)) {
    banned.push(userId);
    await setState(db, 0, 'groq_banned_users', JSON.stringify(banned));
  }
}

export async function unbanGroqUser(db, userId) {
  const existing = await getState(db, 0, 'groq_banned_users');
  const banned = existing ? JSON.parse(existing) : [];
  const filtered = banned.filter((id) => id !== userId);
  await setState(db, 0, 'groq_banned_users', JSON.stringify(filtered));
}

export async function getGroqBannedUsers(db) {
  const existing = await getState(db, 0, 'groq_banned_users');
  return existing ? JSON.parse(existing) : [];
}

// ==================== Groq Chat History (v2.1) ====================

export async function addGroqChatMessage(db, userId, role, content) {
  const key = `groq_chat_${userId}`;
  const existing = await getState(db, 0, key);
  const messages = existing ? JSON.parse(existing) : [];
  messages.push({ role, content: content.slice(0, 1000), timestamp: Date.now() });
  // Keep last 20 messages for context
  if (messages.length > 20) messages.shift();
  await setState(db, 0, key, JSON.stringify(messages));
}

export async function getGroqChatHistory(db, userId) {
  const key = `groq_chat_${userId}`;
  const existing = await getState(db, 0, key);
  return existing ? JSON.parse(existing) : [];
}

export async function clearGroqChatHistory(db, userId) {
  const key = `groq_chat_${userId}`;
  await delState(db, 0, key);
}


// ---- v2.4: downloadable AI Support question/answer audit log ----
export async function addAiSupportLog(db, row) {
  const r = await db.prepare(
    `INSERT INTO ai_support_logs (user_id, username, first_name, lang, question, answer, provider, created_at, feature)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(row.user_id, row.username || null, row.first_name || null, row.lang || 'en',
    String(row.question || '').slice(0, 12000), String(row.answer || '').slice(0, 12000),
    row.provider || null, Number(row.created_at) || Math.floor(Date.now() / 1000),
    String(row.feature || 'ai_support').slice(0, 60)).run();
  return r.meta.last_row_id;
}

export async function getAiSupportLogs(db, limit = 10000) {
  const r = await db.prepare(
    'SELECT * FROM ai_support_logs ORDER BY id DESC LIMIT ?'
  ).bind(Math.max(1, Math.min(20000, Number(limit) || 10000))).all();
  return r.results || [];
}

export async function countAiSupportLogs(db) {
  return (await db.prepare('SELECT COUNT(*) c FROM ai_support_logs').first())?.c || 0;
}

// ---- v2.4: one grouped vocabulary submission per user's report ----
export async function addReportWordBatch(db, batch) {
  const r = await db.prepare(
    `INSERT INTO report_word_batches
     (user_id, username, first_name, chat_id, report_date, report_text, words, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
  ).bind(batch.user_id, batch.username || null, batch.first_name || null, batch.chat_id,
    batch.report_date, batch.report_text, typeof batch.words === 'string' ? batch.words : JSON.stringify(batch.words),
    Number(batch.created_at) || Math.floor(Date.now() / 1000)).run();
  return r.meta.last_row_id;
}

export async function getReportWordBatch(db, id) {
  return db.prepare('SELECT * FROM report_word_batches WHERE id = ?').bind(Number(id)).first();
}

export async function listPendingReportWordBatches(db, limit = 20) {
  const r = await db.prepare(
    "SELECT * FROM report_word_batches WHERE status = 'pending' ORDER BY id DESC LIMIT ?"
  ).bind(Math.max(1, Math.min(100, Number(limit) || 20))).all();
  return r.results || [];
}

export async function countPendingReportWordBatches(db) {
  return (await db.prepare("SELECT COUNT(*) c FROM report_word_batches WHERE status = 'pending'").first())?.c || 0;
}

export async function setReportWordBatchStatus(db, id, status, reviewerId = null, ts = Math.floor(Date.now() / 1000)) {
  await db.prepare(
    'UPDATE report_word_batches SET status = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?'
  ).bind(status, reviewerId, ts, Number(id)).run();
}

// ==================== Custom Rules (v2.1) ====================

export async function getCustomRules(db) {
  const existing = await getState(db, 0, 'custom_rules');
  return existing ? JSON.parse(existing) : null;
}

export async function setCustomRules(db, rules) {
  await setState(db, 0, 'custom_rules', JSON.stringify(rules));
}

export async function resetCustomRules(db) {
  await delState(db, 0, 'custom_rules');
}

// ==================== Vocabulary Suggestions for Admin (v2.1) ====================

export async function addVocabSuggestion(db, suggestion) {
  const key = 'vocab_suggestions_pending';
  const existing = await getState(db, 0, key);
  const suggestions = existing ? JSON.parse(existing) : [];
  const id = `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  suggestions.unshift({ id, ...suggestion, created_at: Date.now() });
  // Keep last 500
  if (suggestions.length > 500) suggestions.length = 500;
  await setState(db, 0, key, JSON.stringify(suggestions));
  return id;
}

export async function getPendingVocabSuggestions(db) {
  const key = 'vocab_suggestions_pending';
  const existing = await getState(db, 0, key);
  return existing ? JSON.parse(existing) : [];
}

export async function getApprovedVocabSuggestions(db) {
  const key = 'vocab_suggestions_approved';
  const existing = await getState(db, 0, key);
  return existing ? JSON.parse(existing) : [];
}

export async function approveVocabSuggestion(db, suggestionId) {
  const pendingKey = 'vocab_suggestions_pending';
  const approvedKey = 'vocab_suggestions_approved';
  
  const pending = await getPendingVocabSuggestions(db);
  const idx = pending.findIndex(s => s.id === suggestionId);
  if (idx === -1) return false;
  
  const [suggestion] = pending.splice(idx, 1);
  suggestion.approved_at = Date.now();
  
  const approved = await getApprovedVocabSuggestions(db);
  approved.unshift(suggestion);
  if (approved.length > 1000) approved.length = 1000;
  
  await setState(db, 0, pendingKey, JSON.stringify(pending));
  await setState(db, 0, approvedKey, JSON.stringify(approved));
  return true;
}

export async function rejectVocabSuggestion(db, suggestionId) {
  const pendingKey = 'vocab_suggestions_pending';
  const pending = await getPendingVocabSuggestions(db);
  const idx = pending.findIndex(s => s.id === suggestionId);
  if (idx === -1) return false;
  
  pending.splice(idx, 1);
  await setState(db, 0, pendingKey, JSON.stringify(pending));
  return true;
}

export async function getVocabSuggestionById(db, suggestionId) {
  const pending = await getPendingVocabSuggestions(db);
  return pending.find(s => s.id === suggestionId);
}

// ==================== Report comprehension quizzes (v2.8.1) ====================
export async function createReportComprehensionQuiz(db, quiz) {
  const r = await db.prepare(
    `INSERT OR IGNORE INTO report_comprehension_quizzes
     (report_id, chat_id, report_date, author_user_id, questions_json, created_at, closes_at, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'open')`
  ).bind(Number(quiz.report_id), Number(quiz.chat_id), String(quiz.report_date), Number(quiz.author_user_id),
    typeof quiz.questions === 'string' ? quiz.questions : JSON.stringify(quiz.questions),
    Number(quiz.created_at), Number(quiz.closes_at)).run();
  const row = await db.prepare('SELECT * FROM report_comprehension_quizzes WHERE report_id = ?')
    .bind(Number(quiz.report_id)).first();
  return { ...row, inserted: Number(r?.meta?.changes || 0) > 0 };
}

export async function getReportComprehensionQuiz(db, quizId) {
  return db.prepare('SELECT * FROM report_comprehension_quizzes WHERE id = ?').bind(Number(quizId)).first();
}

export async function setReportComprehensionQuizMessage(db, quizId, messageId) {
  await db.prepare('UPDATE report_comprehension_quizzes SET group_message_id = ? WHERE id = ?')
    .bind(Number(messageId), Number(quizId)).run();
}

export async function updateReportComprehensionQuestions(db, quizId, questions) {
  await db.prepare("UPDATE report_comprehension_quizzes SET questions_json = ? WHERE id = ? AND status = 'open'")
    .bind(JSON.stringify(Array.isArray(questions) ? questions.slice(0, 3) : []), Number(quizId)).run();
}

export async function startReportComprehensionSession(db, quizId, user, ts) {
  await db.prepare(
    `INSERT OR IGNORE INTO report_comprehension_sessions (quiz_id, user_id, first_name, username, started_at)
     VALUES (?, ?, ?, ?, ?)`
  ).bind(Number(quizId), Number(user.user_id), user.first_name || null, user.username || null, Number(ts)).run();
  return db.prepare('SELECT * FROM report_comprehension_sessions WHERE quiz_id = ? AND user_id = ?')
    .bind(Number(quizId), Number(user.user_id)).first();
}

export async function getReportComprehensionProgress(db, quizId, userId) {
  const r = await db.prepare(
    'SELECT question_index, selected_index, answer_text, is_correct, created_at FROM report_comprehension_answers WHERE quiz_id = ? AND user_id = ? ORDER BY question_index'
  ).bind(Number(quizId), Number(userId)).all();
  return r.results || [];
}

export async function addReportComprehensionAnswer(db, quizId, userId, questionIndex, selectedIndex, isCorrect, ts) {
  const inserted = await db.prepare(
    `INSERT OR IGNORE INTO report_comprehension_answers
     (quiz_id, user_id, question_index, selected_index, is_correct, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).bind(Number(quizId), Number(userId), Number(questionIndex), Number(selectedIndex), isCorrect ? 1 : 0, Number(ts)).run();
  const progress = await getReportComprehensionProgress(db, quizId, userId);
  const correct = progress.reduce((n, answer) => n + (Number(answer.is_correct) ? 1 : 0), 0);
  const completed = progress.length >= 3;
  if (completed) {
    await db.prepare(
      'UPDATE report_comprehension_sessions SET completed_at = COALESCE(completed_at, ?) WHERE quiz_id = ? AND user_id = ?'
    ).bind(Number(ts), Number(quizId), Number(userId)).run();
  }
  return { inserted: Number(inserted?.meta?.changes || 0) > 0, answered: progress.length, correct, completed, progress };
}

export async function addReportComprehensionTextAnswer(db, quizId, userId, questionIndex, answerText, isCorrect, ts) {
  const [inserted] = await db.batch([
    db.prepare(`INSERT OR IGNORE INTO report_comprehension_answers
      (quiz_id,user_id,question_index,selected_index,answer_text,is_correct,created_at)
      SELECT ?,?,?,-1,?,?,? WHERE EXISTS (
        SELECT 1 FROM report_comprehension_quizzes WHERE id=? AND status='open' AND closes_at>?)`)
      .bind(quizId,userId,questionIndex,String(answerText || '').slice(0,1000),isCorrect?1:0,ts,quizId,ts),
    db.prepare(`INSERT OR IGNORE INTO points_ledger(event_key,user_id,amount,reason,earned_day)
      SELECT ?,a.user_id,1,'reading',q.report_date FROM report_comprehension_answers a
      JOIN report_comprehension_quizzes q ON q.id=a.quiz_id
      WHERE a.quiz_id=? AND a.user_id=? AND a.question_index=? AND a.is_correct=1 AND q.author_user_id<>a.user_id`)
      .bind(`reading:${quizId}:${userId}:${questionIndex}`,quizId,userId,questionIndex),
    db.prepare(`UPDATE report_comprehension_sessions SET completed_at=COALESCE(completed_at,?)
      WHERE quiz_id=? AND user_id=? AND 3=(SELECT COUNT(*) FROM report_comprehension_answers WHERE quiz_id=? AND user_id=?)`)
      .bind(ts,quizId,userId,quizId,userId),
  ]);
  const progress = await getReportComprehensionProgress(db, quizId, userId);
  const correct = progress.reduce((n, answer) => n + (Number(answer.is_correct) ? 1 : 0), 0);
  const completed = progress.length >= 3;
  return { inserted: Number(inserted?.meta?.changes || 0) > 0, answered: progress.length, correct, completed, progress };
}

export async function getReportComprehensionLeaderboard(db, quizId) {
  const r = await db.prepare(
    `SELECT s.user_id,
       COALESCE(NULLIF(TRIM(u.first_name), ''), NULLIF(TRIM(s.first_name), ''),
                NULLIF(TRIM(u.username), ''), NULLIF(TRIM(s.username), ''),
                'Participant ' || CAST(s.user_id AS TEXT)) AS display_name,
       s.completed_at, COUNT(a.question_index) AS answered,
       COALESCE(SUM(CASE WHEN a.is_correct = 1 THEN 1 ELSE 0 END), 0) AS correct
     FROM report_comprehension_sessions s
     LEFT JOIN users u ON u.user_id = s.user_id
     LEFT JOIN report_comprehension_answers a ON a.quiz_id = s.quiz_id AND a.user_id = s.user_id
     WHERE s.quiz_id = ? AND s.completed_at IS NOT NULL
       AND s.user_id <> (SELECT author_user_id FROM report_comprehension_quizzes WHERE id = s.quiz_id)
     GROUP BY s.quiz_id, s.user_id, s.completed_at, u.first_name, s.first_name, u.username, s.username
     ORDER BY correct DESC, s.completed_at ASC, display_name COLLATE NOCASE ASC`
  ).bind(Number(quizId)).all();
  return r.results || [];
}

export async function getDueReportComprehensionQuizzes(db, now, limit = 100) {
  const r = await db.prepare(
    "SELECT * FROM report_comprehension_quizzes WHERE status = 'open' AND closes_at <= ? ORDER BY closes_at, id LIMIT ?"
  ).bind(Number(now), Math.max(1, Math.min(500, Number(limit) || 100))).all();
  return r.results || [];
}

export async function closeReportComprehensionQuiz(db, quizId) {
  const r = await db.prepare(
    "UPDATE report_comprehension_quizzes SET status = 'closed' WHERE id = ? AND status = 'open'"
  ).bind(Number(quizId)).run();
  return Number(r?.meta?.changes || 0) > 0;
}

/** Delete identifiable activity records at the two-year ceiling. Shorter existing retention remains in force. */
export async function purgeExpiredPersonalRecords(db, cutoffSeconds, cutoffDate) {
  const cutoff = Number(cutoffSeconds);
  const cutoffMs = cutoff * 1000;
  cutoffDate ??= new Date(cutoffMs).toISOString().slice(0,10);
  await db.batch([
    db.prepare("DELETE FROM feedback WHERE created_at < ? OR (status='draft' AND updated_at < ?)").bind(cutoff,Math.floor(Date.now()/1000)-86400),
    // Keep only current account totals for historical points. Remove dated
    // events and report/quiz identifiers outside the activity retention window.
    db.prepare(`INSERT INTO points_ledger(event_key,user_id,amount,reason,earned_day)
      SELECT 'balance:'||user_id||':'||(amount>0),user_id,SUM(amount),'opening','0000-01-01'
      FROM points_ledger WHERE earned_day<? AND reason<>'opening' GROUP BY user_id,amount>0
      ON CONFLICT(event_key) DO UPDATE SET amount=points_ledger.amount+excluded.amount`).bind(cutoffDate),
    db.prepare("DELETE FROM points_ledger WHERE earned_day<? AND reason<>'opening'").bind(cutoffDate),
    db.prepare('DELETE FROM ai_support_logs WHERE created_at < ?').bind(cutoff),
    db.prepare('DELETE FROM dictionary_suggestions WHERE created_at < ?').bind(cutoff),
    db.prepare('DELETE FROM support_messages WHERE created_at < ?').bind(cutoff),
    db.prepare('DELETE FROM analytics_events WHERE created_at < ?').bind(cutoff),
    db.prepare('DELETE FROM events WHERE ts < ?').bind(cutoff),
    db.prepare('DELETE FROM report_word_batches WHERE created_at < ?').bind(cutoff),
    db.prepare('DELETE FROM quiz_answers WHERE created_at < ?').bind(cutoff),
    db.prepare('DELETE FROM quiz_questions WHERE created_at < ?').bind(cutoff),
    db.prepare('DELETE FROM report_comprehension_answers WHERE created_at < ?').bind(cutoff),
    db.prepare('DELETE FROM report_comprehension_sessions WHERE started_at < ?').bind(cutoff),
    db.prepare('DELETE FROM report_comprehension_quizzes WHERE created_at < ?').bind(cutoff),
    db.prepare('DELETE FROM translation_usage_events WHERE created_at < ?').bind(cutoffMs),
    db.prepare('DELETE FROM report_drafts WHERE updated_at < ?').bind(cutoff),
    db.prepare('DELETE FROM members WHERE last_seen_at IS NOT NULL AND last_seen_at < ?').bind(cutoff),
    db.prepare('DELETE FROM bot_access_bans WHERE created_at < ? AND is_active = 0').bind(cutoff),
    db.prepare('DELETE FROM group_bans WHERE created_at < ? AND is_active = 0').bind(cutoff),
    db.prepare(`DELETE FROM users WHERE last_active_at IS NOT NULL AND last_active_at < ?
      AND NOT EXISTS (SELECT 1 FROM members WHERE members.user_id = users.user_id)
      AND NOT EXISTS (SELECT 1 FROM queue WHERE queue.user_id = users.user_id)
      AND NOT EXISTS (SELECT 1 FROM invites WHERE invites.user_id = users.user_id AND invites.status = 'active')`).bind(cutoff),
    db.prepare("DELETE FROM points_ledger WHERE reason='opening' AND NOT EXISTS (SELECT 1 FROM users u WHERE u.user_id=points_ledger.user_id)"),
  ]);
  // AI chat context is timestamped JSON in bot_state; trim messages at the same two-year ceiling.
  const histories = await db.prepare("SELECT key, value FROM bot_state WHERE chat_id = 0 AND key GLOB 'groq_chat_[0-9]*'").all();
  for (const row of histories.results || []) {
    try {
      const messages = JSON.parse(row.value || '[]');
      const retained = Array.isArray(messages) ? messages.filter(m => Number(m.timestamp || 0) >= cutoffMs) : [];
      if (retained.length) await setState(db, 0, row.key, JSON.stringify(retained));
      else await delState(db, 0, row.key);
    } catch { await delState(db, 0, row.key); }
  }

}

// ==================== Translation Tracking (v2.1) ====================

export async function getTranslationRecord(db, chatId, messageId, lang, hash = null) {
  const key = `translation_${chatId}_${messageId}_${lang}`;
  const existing = await getState(db, 0, key);
  const record = existing ? JSON.parse(existing) : null;
  return record && (!hash || record.hash === hash) && Date.now() - record.created_at < 86400000 ? record : null;
}

export async function setTranslationRecord(db, chatId, messageId, lang, translation, hash = null) {
  const key = `translation_${chatId}_${messageId}_${lang}`;
  const record = { translation, hash, created_at: Date.now() };
  await setState(db, 0, key, JSON.stringify(record));
}

/**
 * Atomically reserve one group-translation request against the existing
 * Tehran-calendar minute/hour/day quotas. The conditional INSERT is a single
 * SQLite write statement, so concurrent updates cannot overwrite one another
 * as they did with JSON read-modify-write counters in bot_state.
 */
export async function reserveTranslationUsage(db, userId, chatId, windows = {}) {
  const uid = Number(userId);
  const cid = Number(chatId);
  const now = Math.floor(Number(windows.now ?? Date.now()));
  const minuteStart = Math.floor(Number(windows.minuteStart ?? now));
  const hourStart = Math.floor(Number(windows.hourStart ?? now));
  const dayStart = Math.floor(Number(windows.dayStart ?? now));
  const userMinuteLimit = Math.max(1, Number(windows.userMinuteLimit) || 10);
  const groupHourLimit = Math.max(1, Number(windows.groupHourLimit) || 50);
  const userDayLimit = Math.max(1, Number(windows.userDayLimit) || 200);

  const inserted = await db.prepare(
    `INSERT INTO translation_usage_events (user_id, chat_id, created_at)
     SELECT ?, ?, ?
     WHERE (SELECT COUNT(*) FROM translation_usage_events
            WHERE user_id = ? AND created_at >= ?) < ?
       AND (SELECT COUNT(*) FROM translation_usage_events
            WHERE chat_id = ? AND created_at >= ?) < ?
       AND (SELECT COUNT(*) FROM translation_usage_events
            WHERE user_id = ? AND created_at >= ?) < ?`
  ).bind(
    uid, cid, now,
    uid, minuteStart, userMinuteLimit,
    cid, hourStart, groupHourLimit,
    uid, dayStart, userDayLimit,
  ).run();

  if (Number(inserted?.meta?.changes || 0) > 0) return { allowed: true, limit: null };

  const counts = await db.prepare(
    `SELECT
       (SELECT COUNT(*) FROM translation_usage_events WHERE user_id = ? AND created_at >= ?) AS user_minute_count,
       (SELECT COUNT(*) FROM translation_usage_events WHERE chat_id = ? AND created_at >= ?) AS group_hour_count,
       (SELECT COUNT(*) FROM translation_usage_events WHERE user_id = ? AND created_at >= ?) AS user_day_count`
  ).bind(uid, minuteStart, cid, hourStart, uid, dayStart).first();

  const limit = Number(counts?.user_minute_count || 0) >= userMinuteLimit ? 'minute'
    : Number(counts?.group_hour_count || 0) >= groupHourLimit ? 'hour'
      : Number(counts?.user_day_count || 0) >= userDayLimit ? 'day' : 'unknown';
  return { allowed: false, limit, counts };
}

export async function deleteOldTranslationUsageEvents(db, before) {
  await db.prepare('DELETE FROM translation_usage_events WHERE created_at < ?')
    .bind(Number(before)).run();
}


export async function groupLocked(DB,chatId) {
  return !!(await DB.prepare('SELECT locked FROM group_locks WHERE chat_id=?').bind(chatId).first())?.locked;
}
