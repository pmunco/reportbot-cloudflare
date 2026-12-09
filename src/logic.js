import { DateTime } from 'luxon';
import crypto from 'crypto';

export const TEHRAN = 'Asia/Tehran';
export const TAG_PATTERN = /#bericht(?![\p{L}\p{N}_])/iu;

// Persian / Arabic script ranges
export const PERSIAN_ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

export function hasPersianArabic(text) {
  return !!text && PERSIAN_ARABIC.test(text);
}

/**
 * Returns today's date in Tehran timezone as YYYY-MM-DD
 */
export function todayTehran() {
  return DateTime.now().setZone(TEHRAN).toISODate();
}

/**
 * Classifies a message as "report", "ignore", or "short"
 * @param {string|null} text - message text
 * @returns {string} - classification result
 */
export function classifyMessage(text) {
  if (!text) return 'ignore';
  if (!TAG_PATTERN.test(text)) return 'ignore';
  if (text.length < 300) return 'short';
  return 'report';
}

/**
 * Normalizes and hashes text for copy detection
 * @param {string} text - original text
 * @returns {string} - SHA256 hash
 */
export function textHash(text) {
  const normalized = text
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[^\w\s]/g, '')
    .trim();
  return crypto.createHash('sha256').update(normalized, 'utf8').digest('hex');
}

/**
 * Returns array of last 7 dates ending with today, oldest first
 * @param {string} today - YYYY-MM-DD
 * @returns {string[]} - array of dates
 */
export function lastDays(today) {
  const dt = DateTime.fromISO(today);
  const days = [];
  for (let i = 6; i >= 0; i--) {
    days.push(dt.minus({ days: i }).toISODate());
  }
  return days;
}

/**
 * Checks if a member is a veteran (joined > 30 days ago)
 * @param {string} joinedAt - YYYY-MM-DD
 * @param {string} today - YYYY-MM-DD
 * @returns {boolean}
 */
export function isVeteran(joinedAt, today) {
  const joined = DateTime.fromISO(joinedAt);
  const now = DateTime.fromISO(today);
  return now.diff(joined, 'days').days > 30;
}

/**
 * Returns day status for a user on a specific date
 * @param {number} userId
 * @param {string} date - YYYY-MM-DD
 * @param {Object[]} reports - array of {user_id, date}
 * @param {Object[]} excuses - array of {user_id, date}
 * @returns {string} - "🟢" | "🟡" | "🔴"
 */
export function dayStatus(userId, date, reports, excuses) {
  if (reports.some(r => r.user_id === userId && r.date === date)) {
    return '🟢';
  }
  if (excuses.some(e => e.user_id === userId && e.date === date)) {
    return '🟡';
  }
  return '🔴';
}

/**
 * Builds grid rows for all members
 * @param {Object[]} members - array of {user_id, username, joined_at}
 * @param {Object[]} reports
 * @param {Object[]} excuses
 * @param {string} today
 * @returns {Object[]} - array of {username, veteran, days, score}
 */
export function buildGrid(members, reports, excuses, today) {
  const dates = lastDays(today);
  const rows = members.map(m => {
    const days = dates.map(d => dayStatus(m.user_id, d, reports, excuses));
    const score = days.filter(s => s === '🟢').length;
    return {
      username: m.username,
      veteran: isVeteran(m.joined_at, today),
      days,
      score
    };
  });
  
  // Sort by score desc, then username asc
  rows.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.username.localeCompare(b.username);
  });
  
  return rows;
}

/**
 * Formats the report text
 * @param {Object[]} rows - output from buildGrid
 * @param {string} today
 * @returns {string}
 */
export function formatReport(rows, today) {
  if (rows.length === 0) return 'No active members.';
  
  const dates = lastDays(today);
  const header = dates.map(d => d.slice(5)).join(' '); // MM-DD
  
  let text = `📊 Status Report (${today})\n\n`;
  text += `      ${header}\n`;
  text += '─'.repeat(50) + '\n';
  
  for (const row of rows) {
    const badge = row.veteran ? '⭐' : '  ';
    const grid = row.days.join(' ');
    text += `${badge} ${row.username}\n   ${grid}\n`;
  }
  
  text += '\n🟢 Report | 🟡 Excused | 🔴 Missed';
  
  return text;
}
