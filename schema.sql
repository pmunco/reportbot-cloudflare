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

CREATE TABLE IF NOT EXISTS logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT NOT NULL,
    level TEXT NOT NULL,
    message TEXT NOT NULL,
    chat_id INTEGER,
    user_id INTEGER
);

CREATE INDEX IF NOT EXISTS idx_reports_lookup ON reports(chat_id, user_id, date);
CREATE INDEX IF NOT EXISTS idx_reports_hash ON reports(chat_id, text_hash, date);
CREATE INDEX IF NOT EXISTS idx_logs_timestamp ON logs(timestamp);
