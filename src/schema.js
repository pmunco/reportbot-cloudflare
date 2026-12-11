// AUTO-GENERATED from schema.sql – tables are created automatically at startup.
// Re-generate after editing schema.sql:  node scripts/gen-schema.mjs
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
  "ALTER TABLE reports ADD COLUMN message_id INTEGER"
];

let ready = false;
let lastTry = 0;

/** Check if a column exists in a table. */
async function columnExists(DB, table, column) {
  const result = await DB.prepare(`PRAGMA table_info(${table})`).all();
  return (result.results || []).some((col) => col.name === column);
}

/** Creates missing tables once per Worker instance (idempotent). */
export async function ensureSchema(DB) {
  if (ready) return;
  if (Date.now() - lastTry < 60000) return;   // after a failure retry at most once a minute
  lastTry = Date.now();
  try {
    // Execute CREATE statements first
    for (const stmt of SCHEMA) {
      if (stmt.trim().startsWith('CREATE') || stmt.trim().startsWith('ALTER')) {
        // For ALTER TABLE ADD COLUMN, check if column exists first
        if (stmt.trim().startsWith('ALTER TABLE')) {
          const match = stmt.match(/ALTER TABLE (\w+) ADD COLUMN (\w+)/i);
          if (match) {
            const [, table, column] = match;
            const exists = await columnExists(DB, table, column);
            if (exists) continue; // skip if column already exists
          }
        }
        await DB.prepare(stmt).run();
      }
    }
    ready = true;
  } catch (e) {
    console.error('ensureSchema failed', e);
  }
}
