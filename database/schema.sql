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

-- ===== v9: AI report workflow, dictionary quizzes and daily themes =====
CREATE TABLE IF NOT EXISTS report_drafts (
    user_id INTEGER PRIMARY KEY,
    chat_id INTEGER NOT NULL,
    date TEXT NOT NULL,
    original TEXT NOT NULL,
    revised TEXT NOT NULL,
    feedback TEXT NOT NULL DEFAULT '',
    related INTEGER NOT NULL DEFAULT 0,
    stage TEXT NOT NULL DEFAULT 'preview',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS dictionary_suggestions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    word TEXT NOT NULL,
    meaning_fa TEXT NOT NULL,
    meaning_en TEXT NOT NULL,
    meaning_de TEXT NOT NULL,
    wrong_fa TEXT NOT NULL,
    wrong_en TEXT NOT NULL,
    wrong_de TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_dictionary_status ON dictionary_suggestions(status, id);

CREATE TABLE IF NOT EXISTS quiz_questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    suggestion_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    word TEXT NOT NULL,
    correct TEXT NOT NULL,
    options TEXT NOT NULL,
    lang TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_quiz_user ON quiz_questions(user_id, status, id);

CREATE TABLE IF NOT EXISTS quiz_answers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    question_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    selected TEXT NOT NULL,
    correct INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    UNIQUE(question_id)
);

CREATE TABLE IF NOT EXISTS themes (
    chat_id INTEGER PRIMARY KEY,
    date TEXT NOT NULL,
    theme TEXT NOT NULL,
    prompt TEXT NOT NULL,
    created_at INTEGER NOT NULL
);

ALTER TABLE reports ADD COLUMN theme_bonus INTEGER NOT NULL DEFAULT 0;
ALTER TABLE reports ADD COLUMN message_id INTEGER;

ALTER TABLE report_drafts ADD COLUMN explanations TEXT NOT NULL DEFAULT '[]';
ALTER TABLE report_drafts ADD COLUMN vocabulary TEXT NOT NULL DEFAULT '[]';


-- ===== v2.3: group broadcasts, deployment notices, editable announcements =====
CREATE TABLE IF NOT EXISTS group_broadcasts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    text TEXT NOT NULL,
    chat_ids TEXT NOT NULL,
    admin_id INTEGER,
    created_at INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'running',
    last_index INTEGER NOT NULL DEFAULT 0,
    total INTEGER NOT NULL DEFAULT 0,
    sent INTEGER NOT NULL DEFAULT 0,
    failed INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS deployment_notices (
    version_id TEXT PRIMARY KEY,
    created_at INTEGER NOT NULL,
    last_user_id INTEGER NOT NULL DEFAULT 0,
    total INTEGER NOT NULL DEFAULT 0,
    sent INTEGER NOT NULL DEFAULT 0,
    failed INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'running'
);


CREATE TABLE IF NOT EXISTS announcement_drafts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    text TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft',
    provider TEXT,
    channel_message_id INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    posted_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_announcement_drafts_created ON announcement_drafts(id DESC);


-- ===== v2.4: translated report previews, user-selected vocabulary batches, AI support audit log =====
ALTER TABLE report_drafts ADD COLUMN translation TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS report_word_batches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    username TEXT,
    first_name TEXT,
    chat_id INTEGER NOT NULL,
    report_date TEXT NOT NULL,
    report_text TEXT NOT NULL,
    words TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at INTEGER NOT NULL,
    reviewed_at INTEGER,
    reviewed_by INTEGER
);
CREATE INDEX IF NOT EXISTS idx_report_word_batches_status ON report_word_batches(status, id);

CREATE TABLE IF NOT EXISTS ai_support_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    username TEXT,
    first_name TEXT,
    lang TEXT NOT NULL,
    question TEXT NOT NULL,
    answer TEXT NOT NULL,
    provider TEXT,
    created_at INTEGER NOT NULL
);
ALTER TABLE ai_support_logs ADD COLUMN feature TEXT NOT NULL DEFAULT 'ai_support';
CREATE INDEX IF NOT EXISTS idx_ai_support_logs_created ON ai_support_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_support_logs_user ON ai_support_logs(user_id, created_at DESC);

ALTER TABLE members ADD COLUMN first_name TEXT;


-- Temporary bot messages are deleted on the next action or after a short TTL.
CREATE TABLE IF NOT EXISTS message_cleanup (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    chat_id INTEGER NOT NULL,
    message_id INTEGER NOT NULL,
    delete_at INTEGER NOT NULL DEFAULT 0,
    trigger TEXT NOT NULL DEFAULT 'timer',
    created_at INTEGER NOT NULL,
    UNIQUE (chat_id, message_id)
);
CREATE INDEX IF NOT EXISTS idx_message_cleanup_due ON message_cleanup(trigger, delete_at);

-- ===== v2.7.2: atomic group-translation quota reservations =====
CREATE TABLE IF NOT EXISTS translation_usage_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    chat_id INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    source_key TEXT UNIQUE
);
CREATE INDEX IF NOT EXISTS idx_translation_usage_user_time
    ON translation_usage_events(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_translation_usage_chat_time
    ON translation_usage_events(chat_id, created_at);


-- ===== v2.8: translation preference, manual group bans, durable analytics =====
ALTER TABLE users ADD COLUMN translation_lang TEXT;

CREATE TABLE IF NOT EXISTS group_bans (
    chat_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    banned_by INTEGER NOT NULL,
    reason TEXT,
    created_at INTEGER NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    unbanned_by INTEGER,
    unbanned_at INTEGER,
    PRIMARY KEY (chat_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_group_bans_active ON group_bans(chat_id, is_active, user_id);

CREATE TABLE IF NOT EXISTS analytics_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_name TEXT NOT NULL,
    user_id INTEGER,
    chat_id INTEGER,
    properties TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_analytics_event_time ON analytics_events(event_name, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_analytics_user_time ON analytics_events(user_id, created_at DESC);

-- ===== v2.8.1: versioned consent, global access moderation, report comprehension quizzes =====
ALTER TABLE users ADD COLUMN consent_version TEXT;
ALTER TABLE users ADD COLUMN consented_at INTEGER;
ALTER TABLE users ADD COLUMN consent_withdrawn_at INTEGER;
ALTER TABLE users ADD COLUMN last_active_at INTEGER;
ALTER TABLE members ADD COLUMN last_seen_at INTEGER;

CREATE TABLE IF NOT EXISTS bot_access_bans (
    user_id INTEGER PRIMARY KEY,
    banned_by INTEGER NOT NULL,
    reason TEXT NOT NULL DEFAULT 'admin',
    created_at INTEGER NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    unbanned_by INTEGER,
    unbanned_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_bot_access_bans_active ON bot_access_bans(is_active, user_id);

CREATE TABLE IF NOT EXISTS report_comprehension_quizzes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    report_id INTEGER NOT NULL UNIQUE,
    chat_id INTEGER NOT NULL,
    report_date TEXT NOT NULL,
    author_user_id INTEGER NOT NULL,
    questions_json TEXT NOT NULL,
    group_message_id INTEGER,
    created_at INTEGER NOT NULL,
    closes_at INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'open'
);
CREATE INDEX IF NOT EXISTS idx_report_quizzes_due ON report_comprehension_quizzes(status, closes_at);
CREATE INDEX IF NOT EXISTS idx_report_quizzes_chat_date ON report_comprehension_quizzes(chat_id, report_date);

CREATE TABLE IF NOT EXISTS report_comprehension_sessions (
    quiz_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    first_name TEXT,
    username TEXT,
    started_at INTEGER NOT NULL,
    completed_at INTEGER,
    PRIMARY KEY (quiz_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_report_quiz_sessions_user ON report_comprehension_sessions(user_id, started_at DESC);

CREATE TABLE IF NOT EXISTS report_comprehension_answers (
    quiz_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    question_index INTEGER NOT NULL,
    selected_index INTEGER NOT NULL DEFAULT -1,
    is_correct INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (quiz_id, user_id, question_index)
);
ALTER TABLE report_comprehension_answers ADD COLUMN answer_text TEXT;
CREATE INDEX IF NOT EXISTS idx_report_quiz_answers_score ON report_comprehension_answers(quiz_id, user_id, is_correct);

-- v3.0.0. D1 indexes and transient webhook receipt records.
CREATE INDEX IF NOT EXISTS idx_members_user ON members(user_id, chat_id);
CREATE INDEX IF NOT EXISTS idx_queue_fifo ON queue(level, joined_at, user_id);
CREATE TABLE IF NOT EXISTS webhook_updates (
    update_id INTEGER PRIMARY KEY,
    payload TEXT,
    received_at INTEGER NOT NULL,
    lease_until INTEGER NOT NULL DEFAULT 0,
    attempts INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_webhook_pending ON webhook_updates(lease_until) WHERE payload IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_webhook_age ON webhook_updates(received_at);

-- V3 phase one. All tables are additive. Existing groups start unlocked.
CREATE TABLE IF NOT EXISTS group_locks (
    chat_id INTEGER PRIMARY KEY,
    locked INTEGER NOT NULL CHECK(locked IN (0,1)),
    changed_by INTEGER NOT NULL,
    changed_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS points_ledger (
    event_key TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    amount INTEGER NOT NULL CHECK(amount <> 0),
    reason TEXT NOT NULL,
    earned_day TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_points_owner ON points_ledger(user_id,earned_day);
CREATE TABLE IF NOT EXISTS feedback (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    category TEXT NOT NULL CHECK(category IN ('bug','idea')),
    original TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT '',
    revision TEXT NOT NULL DEFAULT '',
    submitted TEXT NOT NULL DEFAULT '',
    question TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','pending','waiting','approved','declined')),
    reviewer INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    source_id INTEGER NOT NULL,
    UNIQUE(user_id,source_id)
);
CREATE INDEX IF NOT EXISTS idx_feedback_inbox ON feedback(status,updated_at);
CREATE INDEX IF NOT EXISTS idx_feedback_owner ON feedback(user_id,id);

-- Additional fields for moderation. Existing reports, points and decisions are preserved.
ALTER TABLE feedback ADD COLUMN ai_priority TEXT CHECK(ai_priority IN ('high','medium','low'));
ALTER TABLE feedback ADD COLUMN priority TEXT CHECK(priority IN ('high','medium','low'));
ALTER TABLE group_broadcasts ADD COLUMN retry_at INTEGER NOT NULL DEFAULT 0;
