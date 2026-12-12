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
export function classifyMessage(text, limit = 300) {
  if (!text) return 'ignore';
  if (!TAG_PATTERN.test(text)) return 'ignore';
  if (text.length < limit) return 'short';
  return 'report';
}

/**
 * Normalizes and hashes text for copy detection
 * @param {string} text - original text
 * @returns {string} - SHA256 hash
 */
export function textHash(text) {
  // Unicode-aware: keep letters/digits of every language (ä ö ü ß, Persian …), drop punctuation
  const normalized = text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  // the "u" prefix marks hashes of this version (older ones were ASCII-only, see rehashTick)
  return 'u' + crypto.createHash('sha256').update(normalized, 'utf8').digest('hex');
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
export function dayStatus(userId, date, reports, excuses, joinedAt = null, liveToday = null) {
  if (joinedAt && date < joinedAt) return '⚪️';          // member was not in the group yet
  if (reports.some(r => r.user_id === userId && r.date === date)) return '🟢';
  if (excuses.some(e => e.user_id === userId && e.date === date)) return '🟡';
  if (liveToday && date === liveToday) return '⭕️';      // today, still open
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
export function buildGrid(members, reports, excuses, today, liveToday = todayTehran()) {
  const dates = lastDays(today);
  const rows = members.map(m => {
    const days = dates.map(d => dayStatus(m.user_id, d, reports, excuses, m.joined_at, liveToday));
    const score = days.filter(s => s === '🟢').length;
    return {
      user_id: m.user_id,
      username: m.username,
      first_name: m.first_name || null,
      veteran: isVeteran(m.joined_at, today),
      days,
      score
    };
  });
  
  // Sort by score desc, then username asc (with null fallback)
  rows.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const unameA = a.username || a.first_name || a.user_id || '';
    const unameB = b.username || b.first_name || b.user_id || '';
    return unameA.localeCompare(unameB);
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
  const escapeHtml = (value) => String(value ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
  if (rows.length === 0) return '<b>📊 Daily status report</b>\n\nNo active members.';

  const dates = lastDays(today);
  const header = dates.map(d => d.slice(5)).join('  ');
  let text = `📊 <b>Daily status report · ${escapeHtml(today)}</b>\n\n`;
  text += `<code>       ${header}</code>\n`;
  text += '━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n';

  for (const row of rows) {
    const badge = row.veteran ? '⭐' : '👤';
    const displayName = row.username || row.first_name || `User ${row.user_id}`;
    const name = row.user_id
      ? `<a href="tg://user?id=${Number(row.user_id)}">${escapeHtml(displayName)}</a> <code>(${Number(row.user_id)})</code>`
      : escapeHtml(displayName);
    text += `${badge} ${name}\n   ${row.days.join('  ')}\n`;
  }

  text += '\n🟢 Report  ·  🟡 Excused  ·  🔴 Missed\n⭕️ Pending today  ·  ⚪️ Not in group yet';
  return text;
}


/**
 * Current streak: consecutive days with a report, counting back from today
 * (or from yesterday if today isn't reported yet). Excused days keep the
 * streak alive but don't add to it.
 */
export function currentStreak(reportDates, excuseDates, today) {
  const reports = new Set(reportDates);
  const excuses = new Set(excuseDates);
  let d = DateTime.fromISO(today);
  const t0 = d.toISODate();
  if (!reports.has(t0) && !excuses.has(t0)) d = d.minus({ days: 1 });
  let streak = 0;
  for (let i = 0; i < 400; i++) {
    const k = d.toISODate();
    if (reports.has(k)) streak++;
    else if (!excuses.has(k)) break;
    d = d.minus({ days: 1 });
  }
  return streak;
}

export function weekScore(reportDates, today) {
  const set = new Set(reportDates);
  return lastDays(today).filter((d) => set.has(d)).length;
}

function groupDates(rows) {
  const map = new Map();
  for (const r of rows) {
    if (!map.has(r.user_id)) map.set(r.user_id, []);
    map.get(r.user_id).push(r.date);
  }
  return map;
}

/**
 * Returns [{user_id, username, streak, week}] sorted by streak, then week, then name.
 */
export function buildLeaderboard(members, reports, excuses, today) {
  const rep = groupDates(reports);
  const exc = groupDates(excuses);
  const rows = members.map((m) => ({
    user_id: m.user_id,
    username: m.username,
    streak: currentStreak(rep.get(m.user_id) || [], exc.get(m.user_id) || [], today),
    week: weekScore(rep.get(m.user_id) || [], today),
  }));
  rows.sort((a, b) =>
    b.streak - a.streak || b.week - a.week || String(a.username).localeCompare(String(b.username))
  );
  return rows;
}

export function streakFor(userId, reports, excuses, today) {
  const r = reports.filter((x) => x.user_id === userId).map((x) => x.date);
  const e = excuses.filter((x) => x.user_id === userId).map((x) => x.date);
  return { streak: currentStreak(r, e, today), week: weekScore(r, today) };
}

/** Splits a long text at line breaks into parts of at most `max` characters (Telegram limit is 4096). */
export function splitMessage(text, max = 4000) {
  const parts = [];
  let rest = String(text);
  while (rest.length > max) {
    let end = rest.lastIndexOf('\n', max - 1) + 1;
    if (end < max / 2) end = max;
    // Do not split a surrogate pair (emoji).
    if (/[\uD800-\uDBFF]/.test(rest[end - 1])) end--;
    parts.push(rest.slice(0, end));
    rest = rest.slice(end);
  }
  if (rest || !parts.length) parts.push(rest);
  return parts;
}
