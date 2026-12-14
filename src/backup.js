import { InputFile } from 'grammy';

// Persistent business, dictionary, AI-conversation, moderation and analytics data are backed up.
// Invite links and the short-lived operational events table are intentionally skipped.
const TABLES = [
  'groups', 'members', 'level_groups', 'users', 'queue',
  'reports', 'flags', 'excuses', 'settings',
  'bot_state', 'support_messages', 'broadcasts', 'group_broadcasts', 'deployment_notices', 'announcement_drafts',
  'report_drafts', 'dictionary_suggestions', 'quiz_questions', 'quiz_answers', 'themes',
  'report_word_batches', 'ai_support_logs', 'translation_usage_events',
  'group_bans', 'analytics_events', 'bot_access_bans', 'points_ledger', 'group_locks', 'feedback',
  'report_comprehension_quizzes', 'report_comprehension_sessions', 'report_comprehension_answers',
];
// transient conversation states inside bot_state
const SKIP_STATE = /^(test_reset_|report_mode_|feedback_input_|menu_auth_time|telegram_menu_|departure_|schema_|dict_edit_|ai_support_|group_translate_dictionary_|pending_join_|support_|reply_|bcast_|bcdraft_|group_bcast_|ann_edit_|ann_custom_|grpm_|last_|lock_|report_words_|daily_status_|consent_withdrawal_|pending_report_quiz_|report_quiz_active_|rules_pdf_sent_|consent_join_prompt_|deployment_user_notice_)/;

/** SQL string literal; newlines and semicolons are encoded so any splitter can import it. */
export function lit(v) {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'NULL';
  const s = String(v)
    .replace(/'/g, "''")
    .replace(/\r/g, "'||char(13)||'")
    .replace(/\n/g, "'||char(10)||'")
    .replace(/;/g, "'||char(59)||'");
  return `'${s}'`;
}

export async function buildBackupSql(DB) {
  const stamp = new Date().toISOString();
  const lines = [
    `-- ReportBot backup ${stamp}`,
    '-- Restore into the SAME or a NEW database (run database/schema.sql first on a new one):',
    '--   npx wrangler d1 execute reportbot --remote --file=<this file>',
    '-- WARNING: restoring replaces the current content of the tables below.',
    '',
  ];
  const counts = {};
  for (const table of TABLES) {
    // Never turn a failed read into a destructive, empty restore statement.
    let rows = (await DB.prepare(`SELECT * FROM ${table}`).all()).results;
    if (!Array.isArray(rows)) throw new Error(`Backup could not read ${table}`);
    if (table === 'bot_state') rows = rows.filter((r) => !SKIP_STATE.test(r.key));
    counts[table] = rows.length;
    lines.push(`DELETE FROM ${table};`);
    for (const row of rows) {
      const cols = Object.keys(row);
      lines.push(
        `INSERT INTO ${table} (${cols.map((c) => `"${c}"`).join(', ')}) VALUES (${cols.map((c) => lit(row[c])).join(', ')});`
      );
    }
    lines.push('');
  }
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return { sql: lines.join('\n'), counts, total, stamp };
}

export function backupFile(sql, stamp) {
  const name = `reportbot-backup-${stamp.slice(0, 10)}.sql`;
  return new InputFile(new TextEncoder().encode(sql), name);
}
