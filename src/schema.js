// AUTO-GENERATED from database/schema.sql – tables are created automatically at startup.
// Re-generate after editing database/schema.sql:  node scripts/gen-schema.mjs
export const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS groups (\n    chat_id INTEGER PRIMARY KEY,\n    title TEXT NOT NULL\n)",
  "CREATE TABLE IF NOT EXISTS members (\n    chat_id INTEGER NOT NULL,\n    user_id INTEGER NOT NULL,\n    username TEXT NOT NULL,\n    joined_at TEXT NOT NULL,\n    PRIMARY KEY (chat_id, user_id)\n)",
  "CREATE TABLE IF NOT EXISTS reports (\n    id INTEGER PRIMARY KEY AUTOINCREMENT,\n    chat_id INTEGER NOT NULL,\n    user_id INTEGER NOT NULL,\n    date TEXT NOT NULL,\n    text TEXT NOT NULL,\n    text_hash TEXT NOT NULL,\n    created_at TEXT NOT NULL,\n    valid INTEGER DEFAULT 1,\n    UNIQUE (chat_id, user_id, date, valid) ON CONFLICT IGNORE\n)",
  "CREATE TABLE IF NOT EXISTS flags (\n    report_id INTEGER NOT NULL,\n    flagger_id INTEGER NOT NULL,\n    PRIMARY KEY (report_id, flagger_id)\n)",
  "CREATE TABLE IF NOT EXISTS excuses (\n    chat_id INTEGER NOT NULL,\n    user_id INTEGER NOT NULL,\n    date TEXT NOT NULL,\n    PRIMARY KEY (chat_id, user_id, date)\n)",
  "CREATE TABLE IF NOT EXISTS settings (\n    chat_id INTEGER PRIMARY KEY,\n    char_limit INTEGER DEFAULT 300\n)",
  "CREATE INDEX IF NOT EXISTS idx_reports_lookup ON reports(chat_id, user_id, date)",
  "CREATE INDEX IF NOT EXISTS idx_reports_hash ON reports(chat_id, text_hash, date)",
  "CREATE TABLE IF NOT EXISTS level_groups (\n    chat_id INTEGER PRIMARY KEY,\n    level TEXT NOT NULL,\n    capacity INTEGER NOT NULL DEFAULT 10,\n    created_at TEXT NOT NULL\n)",
  "CREATE TABLE IF NOT EXISTS users (\n    user_id INTEGER PRIMARY KEY,\n    username TEXT,\n    first_name TEXT,\n    lang TEXT,\n    rules_ok INTEGER NOT NULL DEFAULT 0,\n    level TEXT,\n    last_level_change INTEGER NOT NULL DEFAULT 0,\n    reminders INTEGER NOT NULL DEFAULT 1,\n    created_at TEXT NOT NULL\n)",
  "CREATE TABLE IF NOT EXISTS queue (\n    user_id INTEGER PRIMARY KEY,\n    level TEXT NOT NULL,\n    joined_at INTEGER NOT NULL\n)",
  "CREATE TABLE IF NOT EXISTS invites (\n    link TEXT PRIMARY KEY,\n    user_id INTEGER NOT NULL,\n    chat_id INTEGER NOT NULL,\n    level TEXT NOT NULL,\n    expires_at INTEGER NOT NULL,\n    status TEXT NOT NULL DEFAULT 'active'\n)",
  "CREATE TABLE IF NOT EXISTS bot_state (\n    chat_id INTEGER NOT NULL,\n    key TEXT NOT NULL,\n    value TEXT,\n    PRIMARY KEY (chat_id, key)\n)",
  "CREATE TABLE IF NOT EXISTS events (\n    id INTEGER PRIMARY KEY AUTOINCREMENT,\n    ts INTEGER NOT NULL,\n    type TEXT NOT NULL,\n    chat_id INTEGER,\n    user_id INTEGER\n)",
  "CREATE INDEX IF NOT EXISTS idx_invites_user ON invites(user_id, status)",
  "CREATE INDEX IF NOT EXISTS idx_invites_chat ON invites(chat_id, status)",
  "CREATE INDEX IF NOT EXISTS idx_events_ts ON events(ts)",
  "CREATE TABLE IF NOT EXISTS support_messages (\n    id INTEGER PRIMARY KEY AUTOINCREMENT,\n    user_id INTEGER NOT NULL,\n    username TEXT,\n    first_name TEXT,\n    text TEXT NOT NULL,\n    created_at INTEGER NOT NULL,\n    status TEXT NOT NULL DEFAULT 'open'\n)",
  "CREATE INDEX IF NOT EXISTS idx_support_status ON support_messages(status, id)",
  "CREATE TABLE IF NOT EXISTS broadcasts (\n    id INTEGER PRIMARY KEY AUTOINCREMENT,\n    text TEXT NOT NULL,\n    admin_id INTEGER,\n    created_at INTEGER NOT NULL,\n    status TEXT NOT NULL DEFAULT 'running',\n    last_user_id INTEGER NOT NULL DEFAULT 0,\n    total INTEGER NOT NULL DEFAULT 0,\n    sent INTEGER NOT NULL DEFAULT 0,\n    failed INTEGER NOT NULL DEFAULT 0\n)",
  "CREATE TABLE IF NOT EXISTS report_drafts (\n    user_id INTEGER PRIMARY KEY,\n    chat_id INTEGER NOT NULL,\n    date TEXT NOT NULL,\n    original TEXT NOT NULL,\n    revised TEXT NOT NULL,\n    feedback TEXT NOT NULL DEFAULT '',\n    related INTEGER NOT NULL DEFAULT 0,\n    stage TEXT NOT NULL DEFAULT 'preview',\n    created_at INTEGER NOT NULL,\n    updated_at INTEGER NOT NULL\n)",
  "CREATE TABLE IF NOT EXISTS dictionary_suggestions (\n    id INTEGER PRIMARY KEY AUTOINCREMENT,\n    user_id INTEGER NOT NULL,\n    word TEXT NOT NULL,\n    meaning_fa TEXT NOT NULL,\n    meaning_en TEXT NOT NULL,\n    meaning_de TEXT NOT NULL,\n    wrong_fa TEXT NOT NULL,\n    wrong_en TEXT NOT NULL,\n    wrong_de TEXT NOT NULL,\n    status TEXT NOT NULL DEFAULT 'pending',\n    created_at INTEGER NOT NULL\n)",
  "CREATE INDEX IF NOT EXISTS idx_dictionary_status ON dictionary_suggestions(status, id)",
  "CREATE TABLE IF NOT EXISTS quiz_questions (\n    id INTEGER PRIMARY KEY AUTOINCREMENT,\n    suggestion_id INTEGER NOT NULL,\n    user_id INTEGER NOT NULL,\n    word TEXT NOT NULL,\n    correct TEXT NOT NULL,\n    options TEXT NOT NULL,\n    lang TEXT NOT NULL,\n    status TEXT NOT NULL DEFAULT 'pending',\n    created_at INTEGER NOT NULL\n)",
  "CREATE INDEX IF NOT EXISTS idx_quiz_user ON quiz_questions(user_id, status, id)",
  "CREATE TABLE IF NOT EXISTS quiz_answers (\n    id INTEGER PRIMARY KEY AUTOINCREMENT,\n    question_id INTEGER NOT NULL,\n    user_id INTEGER NOT NULL,\n    selected TEXT NOT NULL,\n    correct INTEGER NOT NULL,\n    created_at INTEGER NOT NULL,\n    UNIQUE(question_id)\n)",
  "CREATE TABLE IF NOT EXISTS themes (\n    chat_id INTEGER PRIMARY KEY,\n    date TEXT NOT NULL,\n    theme TEXT NOT NULL,\n    prompt TEXT NOT NULL,\n    created_at INTEGER NOT NULL\n)",
  "ALTER TABLE reports ADD COLUMN theme_bonus INTEGER NOT NULL DEFAULT 0",
  "ALTER TABLE reports ADD COLUMN message_id INTEGER",
  "ALTER TABLE report_drafts ADD COLUMN explanations TEXT NOT NULL DEFAULT '[]'",
  "ALTER TABLE report_drafts ADD COLUMN vocabulary TEXT NOT NULL DEFAULT '[]'",
  "CREATE TABLE IF NOT EXISTS group_broadcasts (\n    id INTEGER PRIMARY KEY AUTOINCREMENT,\n    text TEXT NOT NULL,\n    chat_ids TEXT NOT NULL,\n    admin_id INTEGER,\n    created_at INTEGER NOT NULL,\n    status TEXT NOT NULL DEFAULT 'running',\n    last_index INTEGER NOT NULL DEFAULT 0,\n    total INTEGER NOT NULL DEFAULT 0,\n    sent INTEGER NOT NULL DEFAULT 0,\n    failed INTEGER NOT NULL DEFAULT 0\n)",
  "CREATE TABLE IF NOT EXISTS deployment_notices (\n    version_id TEXT PRIMARY KEY,\n    created_at INTEGER NOT NULL,\n    last_user_id INTEGER NOT NULL DEFAULT 0,\n    total INTEGER NOT NULL DEFAULT 0,\n    sent INTEGER NOT NULL DEFAULT 0,\n    failed INTEGER NOT NULL DEFAULT 0,\n    status TEXT NOT NULL DEFAULT 'running'\n)",
  "CREATE TABLE IF NOT EXISTS announcement_drafts (\n    id INTEGER PRIMARY KEY AUTOINCREMENT,\n    slug TEXT NOT NULL UNIQUE,\n    title TEXT NOT NULL,\n    text TEXT NOT NULL,\n    status TEXT NOT NULL DEFAULT 'draft',\n    provider TEXT,\n    channel_message_id INTEGER,\n    created_at INTEGER NOT NULL,\n    updated_at INTEGER NOT NULL,\n    posted_at INTEGER\n)",
  "CREATE INDEX IF NOT EXISTS idx_announcement_drafts_created ON announcement_drafts(id DESC)",
  "ALTER TABLE report_drafts ADD COLUMN translation TEXT NOT NULL DEFAULT ''",
  "CREATE TABLE IF NOT EXISTS report_word_batches (\n    id INTEGER PRIMARY KEY AUTOINCREMENT,\n    user_id INTEGER NOT NULL,\n    username TEXT,\n    first_name TEXT,\n    chat_id INTEGER NOT NULL,\n    report_date TEXT NOT NULL,\n    report_text TEXT NOT NULL,\n    words TEXT NOT NULL,\n    status TEXT NOT NULL DEFAULT 'pending',\n    created_at INTEGER NOT NULL,\n    reviewed_at INTEGER,\n    reviewed_by INTEGER\n)",
  "CREATE INDEX IF NOT EXISTS idx_report_word_batches_status ON report_word_batches(status, id)",
  "CREATE TABLE IF NOT EXISTS ai_support_logs (\n    id INTEGER PRIMARY KEY AUTOINCREMENT,\n    user_id INTEGER NOT NULL,\n    username TEXT,\n    first_name TEXT,\n    lang TEXT NOT NULL,\n    question TEXT NOT NULL,\n    answer TEXT NOT NULL,\n    provider TEXT,\n    created_at INTEGER NOT NULL\n)",
  "ALTER TABLE ai_support_logs ADD COLUMN feature TEXT NOT NULL DEFAULT 'ai_support'",
  "CREATE INDEX IF NOT EXISTS idx_ai_support_logs_created ON ai_support_logs(created_at DESC)",
  "CREATE INDEX IF NOT EXISTS idx_ai_support_logs_user ON ai_support_logs(user_id, created_at DESC)",
  "ALTER TABLE members ADD COLUMN first_name TEXT",
  "CREATE TABLE IF NOT EXISTS message_cleanup (\n    id INTEGER PRIMARY KEY AUTOINCREMENT,\n    chat_id INTEGER NOT NULL,\n    message_id INTEGER NOT NULL,\n    delete_at INTEGER NOT NULL DEFAULT 0,\n    trigger TEXT NOT NULL DEFAULT 'timer',\n    created_at INTEGER NOT NULL,\n    UNIQUE (chat_id, message_id)\n)",
  "CREATE INDEX IF NOT EXISTS idx_message_cleanup_due ON message_cleanup(trigger, delete_at)",
  "CREATE TABLE IF NOT EXISTS translation_usage_events (\n    id INTEGER PRIMARY KEY AUTOINCREMENT,\n    user_id INTEGER NOT NULL,\n    chat_id INTEGER NOT NULL,\n    created_at INTEGER NOT NULL,\n    source_key TEXT UNIQUE\n)",
  "CREATE INDEX IF NOT EXISTS idx_translation_usage_user_time\n    ON translation_usage_events(user_id, created_at)",
  "CREATE INDEX IF NOT EXISTS idx_translation_usage_chat_time\n    ON translation_usage_events(chat_id, created_at)",
  "ALTER TABLE users ADD COLUMN translation_lang TEXT",
  "CREATE TABLE IF NOT EXISTS group_bans (\n    chat_id INTEGER NOT NULL,\n    user_id INTEGER NOT NULL,\n    banned_by INTEGER NOT NULL,\n    reason TEXT,\n    created_at INTEGER NOT NULL,\n    is_active INTEGER NOT NULL DEFAULT 1,\n    unbanned_by INTEGER,\n    unbanned_at INTEGER,\n    PRIMARY KEY (chat_id, user_id)\n)",
  "CREATE INDEX IF NOT EXISTS idx_group_bans_active ON group_bans(chat_id, is_active, user_id)",
  "CREATE TABLE IF NOT EXISTS analytics_events (\n    id INTEGER PRIMARY KEY AUTOINCREMENT,\n    event_name TEXT NOT NULL,\n    user_id INTEGER,\n    chat_id INTEGER,\n    properties TEXT NOT NULL DEFAULT '{}',\n    created_at INTEGER NOT NULL\n)",
  "CREATE INDEX IF NOT EXISTS idx_analytics_event_time ON analytics_events(event_name, created_at DESC)",
  "CREATE INDEX IF NOT EXISTS idx_analytics_user_time ON analytics_events(user_id, created_at DESC)",
  "ALTER TABLE users ADD COLUMN consent_version TEXT",
  "ALTER TABLE users ADD COLUMN consented_at INTEGER",
  "ALTER TABLE users ADD COLUMN consent_withdrawn_at INTEGER",
  "ALTER TABLE users ADD COLUMN last_active_at INTEGER",
  "ALTER TABLE members ADD COLUMN last_seen_at INTEGER",
  "CREATE TABLE IF NOT EXISTS bot_access_bans (\n    user_id INTEGER PRIMARY KEY,\n    banned_by INTEGER NOT NULL,\n    reason TEXT NOT NULL DEFAULT 'admin',\n    created_at INTEGER NOT NULL,\n    is_active INTEGER NOT NULL DEFAULT 1,\n    unbanned_by INTEGER,\n    unbanned_at INTEGER\n)",
  "CREATE INDEX IF NOT EXISTS idx_bot_access_bans_active ON bot_access_bans(is_active, user_id)",
  "CREATE TABLE IF NOT EXISTS report_comprehension_quizzes (\n    id INTEGER PRIMARY KEY AUTOINCREMENT,\n    report_id INTEGER NOT NULL UNIQUE,\n    chat_id INTEGER NOT NULL,\n    report_date TEXT NOT NULL,\n    author_user_id INTEGER NOT NULL,\n    questions_json TEXT NOT NULL,\n    group_message_id INTEGER,\n    created_at INTEGER NOT NULL,\n    closes_at INTEGER NOT NULL,\n    status TEXT NOT NULL DEFAULT 'open'\n)",
  "CREATE INDEX IF NOT EXISTS idx_report_quizzes_due ON report_comprehension_quizzes(status, closes_at)",
  "CREATE INDEX IF NOT EXISTS idx_report_quizzes_chat_date ON report_comprehension_quizzes(chat_id, report_date)",
  "CREATE TABLE IF NOT EXISTS report_comprehension_sessions (\n    quiz_id INTEGER NOT NULL,\n    user_id INTEGER NOT NULL,\n    first_name TEXT,\n    username TEXT,\n    started_at INTEGER NOT NULL,\n    completed_at INTEGER,\n    PRIMARY KEY (quiz_id, user_id)\n)",
  "CREATE INDEX IF NOT EXISTS idx_report_quiz_sessions_user ON report_comprehension_sessions(user_id, started_at DESC)",
  "CREATE TABLE IF NOT EXISTS report_comprehension_answers (\n    quiz_id INTEGER NOT NULL,\n    user_id INTEGER NOT NULL,\n    question_index INTEGER NOT NULL,\n    selected_index INTEGER NOT NULL DEFAULT -1,\n    is_correct INTEGER NOT NULL,\n    created_at INTEGER NOT NULL,\n    PRIMARY KEY (quiz_id, user_id, question_index)\n)",
  "ALTER TABLE report_comprehension_answers ADD COLUMN answer_text TEXT",
  "CREATE INDEX IF NOT EXISTS idx_report_quiz_answers_score ON report_comprehension_answers(quiz_id, user_id, is_correct)",
  "CREATE INDEX IF NOT EXISTS idx_members_user ON members(user_id, chat_id)",
  "CREATE INDEX IF NOT EXISTS idx_queue_fifo ON queue(level, joined_at, user_id)",
  "CREATE TABLE IF NOT EXISTS webhook_updates (\n    update_id INTEGER PRIMARY KEY,\n    payload TEXT,\n    received_at INTEGER NOT NULL,\n    lease_until INTEGER NOT NULL DEFAULT 0,\n    attempts INTEGER NOT NULL DEFAULT 0\n)",
  "CREATE INDEX IF NOT EXISTS idx_webhook_pending ON webhook_updates(lease_until) WHERE payload IS NOT NULL",
  "CREATE INDEX IF NOT EXISTS idx_webhook_age ON webhook_updates(received_at)",
  "CREATE TABLE IF NOT EXISTS group_locks (\n    chat_id INTEGER PRIMARY KEY,\n    locked INTEGER NOT NULL CHECK(locked IN (0,1)),\n    changed_by INTEGER NOT NULL,\n    changed_at INTEGER NOT NULL\n)",
  "CREATE TABLE IF NOT EXISTS points_ledger (\n    event_key TEXT PRIMARY KEY,\n    user_id INTEGER NOT NULL,\n    amount INTEGER NOT NULL CHECK(amount <> 0),\n    reason TEXT NOT NULL,\n    earned_day TEXT NOT NULL\n)",
  "CREATE INDEX IF NOT EXISTS idx_points_owner ON points_ledger(user_id,earned_day)",
  "CREATE TABLE IF NOT EXISTS feedback (\n    id INTEGER PRIMARY KEY AUTOINCREMENT,\n    user_id INTEGER NOT NULL,\n    category TEXT NOT NULL CHECK(category IN ('bug','idea')),\n    original TEXT NOT NULL,\n    details TEXT NOT NULL DEFAULT '',\n    revision TEXT NOT NULL DEFAULT '',\n    submitted TEXT NOT NULL DEFAULT '',\n    question TEXT NOT NULL DEFAULT '',\n    status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','pending','waiting','approved','declined')),\n    reviewer INTEGER,\n    created_at INTEGER NOT NULL,\n    updated_at INTEGER NOT NULL,\n    source_id INTEGER NOT NULL,\n    UNIQUE(user_id,source_id)\n)",
  "CREATE INDEX IF NOT EXISTS idx_feedback_inbox ON feedback(status,updated_at)",
  "CREATE INDEX IF NOT EXISTS idx_feedback_owner ON feedback(user_id,id)",
  "ALTER TABLE feedback ADD COLUMN ai_priority TEXT CHECK(ai_priority IN ('high','medium','low'))",
  "ALTER TABLE feedback ADD COLUMN priority TEXT CHECK(priority IN ('high','medium','low'))",
  "ALTER TABLE group_broadcasts ADD COLUMN retry_at INTEGER NOT NULL DEFAULT 0"
];

const initialized = new WeakMap();

export async function ensureSchema(DB) {
  if (initialized.has(DB)) return initialized.get(DB);
  const pending = (async () => {
    const version = 'schema_3_1_0';
    // Skip repeated DDL and table scans on cold starts once the entire upgrade has committed.
    const exists = await DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='bot_state'").first();
    if (exists && await DB.prepare("SELECT 1 FROM bot_state WHERE chat_id=0 AND key=?").bind(version).first()) return;
    const fromV3 = exists && await DB.prepare("SELECT 1 FROM bot_state WHERE chat_id=0 AND key='schema_3_0_0_phase1'").first();
    const tables = SCHEMA.filter(s => /^CREATE TABLE/i.test(s));
    const indexes = SCHEMA.filter(s => /^CREATE (UNIQUE )?INDEX/i.test(s));
    if (!fromV3) {
      await DB.batch(tables.map(s => DB.prepare(s)));
      await DB.batch(indexes.map(s => DB.prepare(s)));
    }
    for (const stmt of SCHEMA.filter(s => /^ALTER/i.test(s))) {
      const match = stmt.match(/^ALTER TABLE (\w+) ADD COLUMN (\w+)/i);
      if (!match) throw new Error('Unsupported migration');
      const [, table, column] = match;
      if (fromV3 && !['feedback','group_broadcasts'].includes(table)) continue;
      const hasColumn = async () => (await DB.prepare('PRAGMA table_info(' + table + ')').all()).results.some(c => c.name === column);
      if (!await hasColumn()) {
        try { await DB.prepare(stmt).run(); }
        catch (e) { if (!await hasColumn()) throw e; }
      }
    }

    if(fromV3) {
      await DB.prepare("INSERT OR IGNORE INTO bot_state (chat_id,key,value) VALUES (0,?,'1')").bind(version).run();
      return;
    }
    // Existing user profiles predate activity timestamps. Start their retention clock
    // at this additive migration so old rows are not deleted without a known last-use date.
    await DB.prepare("UPDATE users SET last_active_at = CAST(strftime('%s','now') AS INTEGER) WHERE last_active_at IS NULL").run();
    await DB.prepare("UPDATE members SET last_seen_at = CAST(strftime('%s','now') AS INTEGER) WHERE last_seen_at IS NULL").run();

    // Preserve still-active v2.7 translation quotas when moving from the old
    // JSON counters in bot_state to the atomic event table. Stable source keys
    // make this safe if more than one Worker isolate performs the migration.
    const usageMigration = await DB.prepare(
      "SELECT value FROM bot_state WHERE chat_id = 0 AND key = 'translation_usage_legacy_migrated_v272'"
    ).first();
    if (!usageMigration) {
      const cutoff = Date.now() - 86400000;
      const now = Date.now();
      await DB.prepare(
        "INSERT OR IGNORE INTO translation_usage_events (user_id, chat_id, created_at, source_key) " +
        "SELECT CAST(substr(s.key, length('translation_count_') + 1) AS INTEGER), 0, " +
        "CAST(j.value AS INTEGER), 'legacy-user:' || substr(s.key, length('translation_count_') + 1) || ':' || j.key " +
        "FROM bot_state s, json_each(CASE WHEN json_valid(s.value) AND json_type(s.value) = 'array' THEN s.value ELSE '[]' END) j " +
        "WHERE s.chat_id = 0 AND s.key GLOB 'translation_count_[0-9]*' " +
        "AND CAST(j.value AS INTEGER) BETWEEN ? AND ?"
      ).bind(cutoff, now).run();
      await DB.prepare(
        "INSERT OR IGNORE INTO translation_usage_events (user_id, chat_id, created_at, source_key) " +
        "SELECT 0, CAST(substr(s.key, length('translation_count_group_') + 1) AS INTEGER), " +
        "CAST(j.value AS INTEGER), 'legacy-group:' || substr(s.key, length('translation_count_group_') + 1) || ':' || j.key " +
        "FROM bot_state s, json_each(CASE WHEN json_valid(s.value) AND json_type(s.value) = 'array' THEN s.value ELSE '[]' END) j " +
        "WHERE s.chat_id = 0 AND s.key LIKE 'translation_count_group_%' " +
        "AND CAST(j.value AS INTEGER) BETWEEN ? AND ?"
      ).bind(cutoff, now).run();
      await DB.prepare(
        "INSERT OR IGNORE INTO bot_state (chat_id, key, value) " +
        "VALUES (0, 'translation_usage_legacy_migrated_v272', '1')"
      ).run();
    }
    // Carry forward the theme points promised on retained v2.9 reports. The
    // stable keys also prevent a subsequent restore or upgrade crediting twice.
    await DB.prepare("INSERT OR IGNORE INTO points_ledger(event_key,user_id,amount,reason,earned_day) " +
      "SELECT 'theme:'||chat_id||':'||user_id||':'||date,user_id,theme_bonus,'theme',date FROM reports " +
      "WHERE valid=1 AND theme_bonus>0").run();
    await DB.prepare("INSERT OR IGNORE INTO bot_state (chat_id,key,value) VALUES (0,?,'1')").bind(version).run();
  })();
  initialized.set(DB, pending);
  try { await pending; } catch (e) { initialized.delete(DB); throw e; }
}
