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

export async function addMember(db, chatId, userId, username, joinedAt) {
  await db.prepare(
    `INSERT INTO members (chat_id, user_id, username, joined_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(chat_id, user_id) DO UPDATE SET username = excluded.username`
  ).bind(chatId, userId, username, joinedAt).run();
}

export async function getActiveMembers(db, chatId) {
  const result = await db.prepare(
    'SELECT user_id, username, joined_at FROM members WHERE chat_id = ?'
  ).bind(chatId).all();
  return result.results || [];
}

export async function saveReport(db, chatId, userId, date, text, textHash, createdAt) {
  // Delete any invalid reports for this user on this date
  await db.prepare(
    'DELETE FROM reports WHERE chat_id = ? AND user_id = ? AND date = ? AND valid = 0'
  ).bind(chatId, userId, date).run();
  
  // Try to insert
  const result = await db.prepare(
    'INSERT INTO reports (chat_id, user_id, date, text, text_hash, created_at, valid) VALUES (?, ?, ?, ?, ?, ?, 1)'
  ).bind(chatId, userId, date, text, textHash, createdAt).run();
  
  return result.meta.changes > 0;
}

export async function isCopy(db, chatId, textHash, since) {
  const result = await db.prepare(
    'SELECT 1 FROM reports WHERE chat_id = ? AND text_hash = ? AND date >= ? AND valid = 1 LIMIT 1'
  ).bind(chatId, textHash, since).first();
  return !!result;
}

export async function findReportId(db, chatId, userId, date) {
  const result = await db.prepare(
    'SELECT id FROM reports WHERE chat_id = ? AND user_id = ? AND date = ? AND valid = 1'
  ).bind(chatId, userId, date).first();
  return result?.id || null;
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
