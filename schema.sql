CREATE TABLE IF NOT EXISTS groups (
    chat_id INTEGER PRIMARY KEY,
    title TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS members (
    chat_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    username TEXT NOT NULL,
    joined_at TEXT NOT NULL,
    PRIMARY KEY (chat_id, user_id)
);

CREATE TABLE IF NOT EXISTS reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    chat_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    date TEXT NOT NULL,
    text TEXT NOT NULL,
    text_hash TEXT NOT NULL,
    created_at TEXT NOT NULL,
    valid INTEGER DEFAULT 1,
    UNIQUE (chat_id, user_id, date, valid) ON CONFLICT IGNORE
);

CREATE TABLE IF NOT EXISTS flags (
    report_id INTEGER NOT NULL,
    flagger_id INTEGER NOT NULL,
    PRIMARY KEY (report_id, flagger_id)
);

CREATE TABLE IF NOT EXISTS excuses (
    chat_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    date TEXT NOT NULL,
    PRIMARY KEY (chat_id, user_id, date)
);

CREATE TABLE IF NOT EXISTS settings (
    chat_id INTEGER PRIMARY KEY,
    char_limit INTEGER DEFAULT 300
);

CREATE INDEX IF NOT EXISTS idx_reports_lookup ON reports(chat_id, user_id, date);
CREATE INDEX IF NOT EXISTS idx_reports_hash ON reports(chat_id, text_hash, date);

-- ===== v2: level groups, queue, invites, users =====
CREATE TABLE IF NOT EXISTS level_groups (
    chat_id INTEGER PRIMARY KEY,
    level TEXT NOT NULL,
    capacity INTEGER NOT NULL DEFAULT 10,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
    user_id INTEGER PRIMARY KEY,
    username TEXT,
    first_name TEXT,
    lang TEXT,
    rules_ok INTEGER NOT NULL DEFAULT 0,
    level TEXT,
    last_level_change INTEGER NOT NULL DEFAULT 0,
    reminders INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS queue (
    user_id INTEGER PRIMARY KEY,
    level TEXT NOT NULL,
    joined_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS invites (
    link TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    chat_id INTEGER NOT NULL,
    level TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'active'
);

CREATE TABLE IF NOT EXISTS bot_state (
    chat_id INTEGER NOT NULL,
    key TEXT NOT NULL,
    value TEXT,
    PRIMARY KEY (chat_id, key)
);

CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts INTEGER NOT NULL,
    type TEXT NOT NULL,
    chat_id INTEGER,
    user_id INTEGER
);

CREATE INDEX IF NOT EXISTS idx_invites_user ON invites(user_id, status);
CREATE INDEX IF NOT EXISTS idx_invites_chat ON invites(chat_id, status);
CREATE INDEX IF NOT EXISTS idx_events_ts ON events(ts);

-- ===== v6: support inbox =====
CREATE TABLE IF NOT EXISTS support_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    username TEXT,
    first_name TEXT,
    text TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'open'
);
CREATE INDEX IF NOT EXISTS idx_support_status ON support_messages(status, id);

-- ===== v7: broadcasts =====
CREATE TABLE IF NOT EXISTS broadcasts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    text TEXT NOT NULL,
    admin_id INTEGER,
    created_at INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'running',
    last_user_id INTEGER NOT NULL DEFAULT 0,
    total INTEGER NOT NULL DEFAULT 0,
    sent INTEGER NOT NULL DEFAULT 0,
    failed INTEGER NOT NULL DEFAULT 0
);
