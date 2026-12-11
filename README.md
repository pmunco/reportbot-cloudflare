# ReportBot

A Telegram bot for German-learning groups, running on **Cloudflare Workers** with a **D1** database.
Members write daily reports in **private chat with AI assistance** — the bot revises drafts into natural German, shows an interactive preview, gates publishing with vocabulary quizzes, and posts the finalized report to the user's assigned level group on their behalf. The bot also manages **level groups** (A2, B1, B2/C1) with seat limits, a waiting queue and personal one-hour invite links.

> Built with [grammY](https://grammy.dev), [Luxon](https://moment.github.io/luxon/) and Cloudflare D1. No server needed.

---

## Table of contents

- [Features](#features)
- [How it works](#how-it-works)
- [Commands](#commands)
- [Admin panel](#admin-panel)
- [Setup](#setup)
- [Configuration](#configuration)
- [Scheduled jobs](#scheduled-jobs)
- [Project structure](#project-structure)
- [Database](#database)
- [Changelog](#changelog)
- [Limitations](#limitations)

---

## Features

### AI-Assisted Daily Reports (v2)
- **Private chat workflow**: Tap **«Write report»**, send your draft (any language, up to 3500 chars), the AI revises it into clean, natural German tailored to your level (A2 / B1 / B2–C1), shows an interactive preview with **Confirm / Revise with instructions / Edit draft / Discard** buttons.
- **Multi-provider AI cascade** with automatic failover:
  - **Reports & Translation**: **Claude → Nvidia → Gemini → OpenRouter** (configurable via `AI_PROVIDER_ORDER`)
  - **FAQ & Channel**: **Groq → Cloudflare Workers AI** (configurable via `AI_FAQ_PROVIDER_ORDER`)
- **Gated publishing**: Before posting, eligible users (≥7-day streak or admin) answer a **4-option vocabulary quiz** from admin-approved words. Wrong answers show the correct answer but **do not block** report submission.
- **Duplicate detection**: SHA-256 hash over the last 30 days of reports (all members).
- **Theme bonus**: Daily writing themes generated at midnight Tehran per level group. Reports aligned with the theme earn **+10 bonus points** (stored in `reports.theme_bonus`).
- **Group posting**: On confirmation, the bot publishes the finalized report directly to the user's assigned level group on their behalf.
- Days follow **Tehran time** (UTC+3:30, no DST).
- At **00:00 Tehran** the bot posts a 7-day status grid: 🟢 report · 🟡 excused · 🔴 missed · ⭕️ today, still open · ⚪️ before the member joined.
  Example for someone who joined 2 days ago, reported, skipped a day, and hasn't reported today: `⚪️⚪️⚪️⚪️🟢🔴⭕️`
- `/flag` on a report: 3 flags from different members invalidate it. Admins can `/invalidate` directly.

### Legacy Report Workflow (v1.x)
- A message with the tag `#bericht` and at least **300 characters** counted as the day's report (limit adjustable per group).
- The bot replied to every report attempt: ✅ registered / ⚠️ too short / ❌ copy / ℹ️ already reported.
- Copy detection compared reports from the last 30 days.

### Level groups, queue and invite links
- Three levels: **A2**, **B1**, **B2 / C1**. Several groups per level are possible.
- Each group holds **10 students** (admins and the bot don't count).
- Users pick their level in a private chat with the bot:
  - free seat → they get a **personal invite link**
  - group full → they join that level's **queue** (first come, first served)
- Every link is **single-use** and **expires after 1 hour**. Expired or unused seats go to the next person in the queue.
- Anyone who joins **without their own link is kicked** (ban + unban, so they can come back with a valid link). Links used by someone else don't work either.
- **Level change** is allowed **once per week**; the old seat is freed for the queue.

### Exclusive groups
`/addgroup exclusive` registers a private group:
- no queue, no seat limit, joiners are never kicked, no missed-day kicks;
- you add people yourself;
- reports, `/status`, daily grid, reminders, streaks and the language rule still work normally.

### Missed days
- Counts days **without a report and without an excuse** in the current month.
- Default limit: **5 days per month** (configurable per group, `0` = off).
- Warning DMs at limit−2 and limit−1 (only on a day with a new miss).
- At the limit the member is **removed** and notified; the seat goes to the queue.
- **1-week cooldown** before they can request a seat again.
- Admins and exclusive groups are exempt. Days before a member joined (⚪️) don't count. The counter resets every month.

### Private chat (all buttons)
- First `/start`: choose language (**پارسی / English / Deutsch**) → read the rules in that language → press the **accept** button → main menu.
- Menu buttons: choose/change level · queue position · my streak · leaderboard · reminders on/off · language · AI prompt · contact admin · rules · FAQ · help.
- Every screen has a **Back** button, and every action is confirmed with a message.
- **Leave the queue** (or cancel an unused invite link) with one button; the queue and the seat are updated immediately.

### Vocabulary & 4-Option Quizzes (v2)
- **`/dictionary <word>`** or reply to a message with `/dictionary` — the AI translates the word into **Persian, English, and German**, generates realistic distractors, and forwards it to admins for approval (`✅ Approve` / `❌ Reject`).
- Approved words are served as **4-option quizzes** before report publishing (configurable daily limit via admin panel).
- Wrong answers show the correct answer and **allow publishing** (quiz is not a blocker).
- Admin panel shows pending suggestions with all three meanings and the suggester's name.

### Legacy AI Prompt (v1.x)
- `/prompt` (private chat, or in a group where the bot DMs it) sent a ready-made, copyable prompt for the AI (*German Conversation Maker*: translation, error check, natural alternatives, final version).
- The prompt was personal: it contained the member's level (A2 / B1 / B2/C1) and was written in their chosen language.
- The prompt text lives in `src/i18n.js` (`aiPrompt`) and can be edited freely.

### Contact admin (support inbox)
- Users press **💬 Contact admin** (or `/support`) and write one text message.
- Admins receive it instantly with **Reply** and **Done** buttons, and it is stored in the **📥 Inbox** of the admin panel.
- Replies are typed in the private chat with the bot and delivered to the user in their language, with a button to answer back.
- Limit: 5 messages per user per hour. Text only.

### Broadcast, backup, FAQ
- **Broadcast**: admin panel → 📢 Broadcast. Write the text, check the preview, confirm. It goes to every user of the bot in batches of about 35 per minute (Cloudflare limits), and you get a message when it is finished.
- **Backup**: `/backup` (or panel → 💾 Backup) sends a `.sql` file with all progress (members, reports, excuses, users, queue, settings…). Restore it with
  `npx wrangler d1 execute reportbot --remote --file=reportbot-backup-<date>.sql` (run `schema.sql` first on a new database). Keep a backup before bigger changes.
- **`/rules`** and **`/faq`** show the rules and a FAQ in the member's language (in a group the bot sends them privately).
- **Commands are not case-sensitive** (`/Status` = `/status`).

### Motivation
- **Streaks**: consecutive reported days (excused days keep the streak alive without adding to it).
- **Leaderboard**: top 10 of your group, ranked by streak, then last 7 days.
- **Reminders** at 20:00 Tehran for members without a report or excuse (can be switched off per user).

### Moderation
- **Persian/Arabic filter**: messages in those scripts are deleted. The bot replies `Persisch ist nicht erlaubt` with the user's mention and numeric ID, and deletes its own previous warning each time.
- **Join/leave service messages** are deleted automatically.

---

## How it works

```
User ──/start──▶ Bot (private)
                  │ language → rules → accept → pick level
                  ▼
        free seat?  ── yes ──▶ personal link (1 h, single-use) ──▶ joins group
             │ no
             ▼
          queue (FIFO) ◀── seat freed (leave / kick / expired link)
```

- Telegram sends updates to the Worker via webhook.
- A cron job every 10 minutes expires old links and fills freed seats.
- Seats in use = members − admins; pending links also count, so a group never exceeds its cap.

---

## Commands

Everything else is done with buttons in the private chat.

### General (v2)
| Command | Where | Description |
|---|---|---|
| `/start` | private | Open the menu (language, rules, level) |
| `/help` | anywhere | Help (general + admin sections) |
| `/rules` | anywhere | Show the rules again |
| `/faq` | anywhere | Frequently asked questions |
| `/id` | anywhere | Show your Telegram ID |
| `/report` | private | Start writing a report (AI-assisted) |
| `/dictionary` | private | Suggest a word for vocabulary quizzes |
| `/support` | private | Message the admin |
| `/status` | group | 7-day status grid |
| `/flag` | group, as a reply | Flag a report (3 flags invalidate it) |

### Legacy Commands (v1.x)
| Command | Where | Description |
|---|---|---|
| `/prompt` | anywhere | AI prompt for correcting your report (legacy) |

### Admin only
| Command | Where | Description |
|---|---|---|
| `/panel` | private | Open the admin panel |
| `/backup` | private | Send a backup file of the database |
| `/addgroup` | group | Register the group as a level group (button choice) |
| `/addgroup exclusive` | group | Register as an exclusive group |
| `/removegroup` | group | Unregister the group |
| `/invalidate` | group, as a reply | Invalidate a report |

---

## Admin panel

Open with `/panel` or the 🛠 button in the menu.

| Button | Function |
|---|---|
| 📥 Inbox | Read, reply to and close support messages |
| 📢 Broadcast | Message all users of the bot (preview + confirm) |
| 💾 Backup | Send a backup file |
| 📊 Summary | Seats, pending links, queues, 24 h counters (also sent daily at 00:00) |
| 👥 Groups | List registered groups |
| ✏️ Character limit | Minimum report length per group (±50/±100) |
| 🟡 Excuse member | Excuse a member for today or yesterday |
| ⚠️ Missed-day limit | Days per month before removal (0 = off) |
| 🔁 Refresh queues | Expire links and refill seats now |
| 📚 Dictionary | Pending suggestions with meanings (fa/en/de) + Approve/Reject |
| 🎯 Quiz limit | Daily quiz limit per user (±1, max 10) |

Admins are the IDs in `ADMIN_ID` (comma-separated) plus chat admins for in-group commands.

---

## Setup

**Requirements:** Node.js 18+, a Cloudflare account, a bot token from [@BotFather](https://t.me/BotFather).

```bash
# 1. install
npm install

# 2. create the database and put its id into wrangler.toml
npx wrangler d1 create reportbot

# 3. create the tables (optional: the bot also creates missing tables itself at startup)
npx wrangler d1 execute reportbot --remote --file=schema.sql

# 4. secrets
npx wrangler secret put BOT_TOKEN
npx wrangler secret put ADMIN_ID        # e.g. 123456789 or 123456789,987654321

# 5. deploy
npx wrangler deploy
```

**Set the webhook** (one line; replace token and URL):

```bash
curl -X POST "https://api.telegram.org/bot<BOT_TOKEN>/setWebhook" -H "Content-Type: application/json" -d "{\"url\":\"https://<your-worker>.workers.dev\",\"allowed_updates\":[\"message\",\"chat_member\",\"callback_query\"]}"
```

> `chat_member` and `callback_query` are required for join checks and buttons.

**BotFather settings**
- Disable group privacy (`/setprivacy` → Disable) so the bot sees reports.
- Optional `/setcommands`:
  ```
  start - Open menu
  help - Help
  status - Status grid
  panel - Admin panel
  addgroup - Register group
  removegroup - Unregister group
  flag - Flag a report
  ```

**Per group**
1. Add the bot as **admin** with *Invite users*, *Ban users* and *Delete messages* (exclusive groups only need *Delete messages*).
2. Send `/addgroup` in the group and choose the level (or `/addgroup exclusive`).

**Local development:** create `.dev.vars` with `BOT_TOKEN=...` and `ADMIN_ID=...` (never commit it).

---

## Security

Anyone who knows your Worker URL could post fake updates (for example pretending to be the admin). Protect the webhook with Telegram's **secret token**:

1. Pick a secret (letters, digits, `_` and `-`, up to 256 characters) and register it with the webhook **first**:
   ```bash
   curl -X POST "https://api.telegram.org/bot<BOT_TOKEN>/setWebhook" -H "Content-Type: application/json" -d "{\"url\":\"https://<your-worker>.workers.dev\",\"secret_token\":\"<SECRET>\",\"allowed_updates\":[\"message\",\"chat_member\",\"callback_query\"]}"
   ```
2. Then store it in the Worker and redeploy:
   ```bash
   npx wrangler secret put WEBHOOK_SECRET
   npx wrangler deploy
   ```

Without `WEBHOOK_SECRET` the bot still works, but the daily admin summary shows a warning. Never commit `.dev.vars` or your bot token.

---

## Configuration

| Item | Where | Default |
|---|---|---|
| Bot token | secret `BOT_TOKEN` | – |
| Admin IDs | secret `ADMIN_ID` | – |
| Group capacity | `level_groups.capacity` | 10 |
| Invite link lifetime | `LINK_TTL` in `src/seats.js` | 1 hour |
| Level change cooldown | `WEEK` in `src/seats.js` | 7 days |
| Min. report length | admin panel | 300 |
| Missed-day limit | admin panel | 5 / month |
| Rules text | `src/i18n.js` → `rules` | draft |
| AI prompt | `src/i18n.js` → `aiPrompt` | German Conversation Maker |
| Report retention | `RETENTION_DAYS` in `src/index.js` | 120 days |
| AI provider order (reports/translation) | secret `AI_PROVIDER_ORDER` | anthropic,nvidia,gemini,openrouter |
| AI provider order (FAQ/channel) | secret `AI_FAQ_PROVIDER_ORDER` | groq,cloudflare |
| AI timeout (ms) | secret `AI_TIMEOUT_MS` | 25000 |

### AI Provider API Keys (secrets)

The bot uses **two separate provider cascades** for different use cases:

#### Reports & Translation Cascade (via `AI_PROVIDER_ORDER`)
At least **one** of these must be set. The bot tries them in order:

| Secret | Provider | Example Model |
|---|---|---|
| `ANTHROPIC_API_KEY` | Anthropic Claude | `claude-3-5-sonnet-20241022` |
| `NVIDIA_API_KEY` | NVIDIA | `meta/llama-3.3-70b-instruct` |
| `GEMINI_API_KEY` | Google Gemini | `gemini-2.5-flash-lite` |
| `OPENROUTER_API_KEY` | OpenRouter | `openai/gpt-oss-20b:free` |

#### FAQ & Channel Announcements Cascade (via `AI_FAQ_PROVIDER_ORDER`)
| Secret | Provider | Example Model |
|---|---|---|
| `GROQ_API_KEY` | Groq | `openai/gpt-oss-20b` |
| *(native)* | Cloudflare Workers AI | `@cf/meta/llama-3.1-8b-instruct` |

#### Legacy / Additional Providers (configurable via `AI_PROVIDER_ORDER`)
| Secret | Provider | Example Model |
|---|---|---|
| `DAHL_API_KEY` | Dahl | `MiniMaxAI/MiniMax-M2.7` |
| `TOKENROUTER_API_KEY` | TokenRouter | `openai/gpt-oss-20b` |
| `TOKENHARBOR_API_KEY` | TokenHarbor | `openai/gpt-oss-20b` |

**To add a secret:**
```bash
npx wrangler secret put ANTHROPIC_API_KEY
# paste your key when prompted
npx wrangler deploy
```

> Cloudflare Workers AI requires no API key — it uses the `AI` binding (enabled in `wrangler.toml` with `compatibility_flags = ["nodejs_compat"]`).

**To add a secret:**
```bash
npx wrangler secret put GROQ_API_KEY
# paste your key when prompted
npx wrangler deploy
```

> Cloudflare Workers AI requires no API key — it uses the `AI` binding (enabled in `wrangler.toml` with `compatibility_flags = ["nodejs_compat"]`).

---

## Scheduled jobs

| Cron (UTC) | Tehran time | Job |
|---|---|---|
| `30 20 * * *` | 00:00 | Post status grids, enforce missed days, clean old data, send admin summary |
| `* * * * *` | every minute | Expire links, hand freed seats to the queue, deliver broadcasts |
| `30 16 * * *` | 20:00 | Send reminders |

---

## Project structure

```
├── wrangler.toml        Worker, D1 binding, cron triggers, smart placement
├── schema.sql           All tables (CREATE IF NOT EXISTS)
├── scripts/gen-schema.mjs   Regenerates src/schema.js after editing schema.sql
└── src/
    ├── index.js         Webhook, group handlers, join checks, language filter, cron entry
    ├── private.js       Private-chat menus, onboarding, support inbox, broadcast, backup command, admin panel
    ├── seats.js         Seats, queue, invite links, reminders, missed days, summary
    ├── db.js            D1 queries
    ├── logic.js         Dates, report rules, grid, streaks, leaderboard
    ├── i18n.js          fa / en / de texts, rules, FAQ, help, AI prompt
    ├── schema.js        Tables are created automatically at startup (generated from schema.sql)
    ├── replace.js       "Newest answer replaces the old one" helper
    ├── backup.js        Database backup as a restorable .sql file
    ├── ai.js            Multi-provider AI cascade (Reports: Claude → Nvidia → Gemini → OpenRouter | FAQ/Channel: Groq → Cloudflare)
    └── learning.js      AI report workflow, draft management, quizzes, themes, dictionary
```

---

## Database

| Table | Purpose |
|---|---|
| `groups`, `members` | Known chats and their members |
| `reports`, `flags`, `excuses` | Daily reports, flags, excused days |
| `reports.theme_bonus` | +10 points for theme-aligned reports (v2) |
| `reports.message_id` | Group message ID for rollback on DB failure (v2) |
| `settings` | Per-group minimum report length |
| `level_groups` | Level groups (`EXCL` = exclusive) |
| `users` | Language, rules accepted, level, last level change, reminders |
| `queue` | Waiting list per level |
| `invites` | Personal links and their status |
| `bot_state` | Small values (last warning message, missed-day limit, cooldowns, support/reply sessions, quiz_daily_limit) |
| `support_messages` | Support inbox |
| `broadcasts` | Broadcast jobs and their progress |
| `events` | Joins, leaves, kicks, links (for the admin summary) |
| `report_drafts` | AI report drafts with preview stage (v2) |
| `dictionary_suggestions` | User-suggested words with fa/en/de meanings + distractors (v2) |
| `quiz_questions` | 4-option vocabulary quizzes before report publishing (v2) |
| `quiz_answers` | User quiz answers (correct/incorrect) (v2) |
| `themes` | Daily writing themes per group (v2) |

---

## Changelog

### v2 (AI-Assisted Reports & Vocabulary Quizzes)
- **Private AI report workflow**: `/report` or "Write report" button → draft → AI revision → interactive preview (Confirm / Revise / Edit / Discard) → quiz gate → group posting
- **Multi-provider AI cascade**: 
  - **Reports & Translation**: Claude → Nvidia → Gemini → OpenRouter (timeout handling & JSON extraction)
  - **FAQ & Channel**: Groq → Cloudflare Workers AI
- **Vocabulary system**: `/dictionary <word>` or reply with `/dictionary` → AI translates to fa/en/de + distractors → admin approval → 4-option quizzes
- **Daily themes**: Cron at midnight Tehran generates level-tailored themes; theme-aligned reports earn **+10 bonus points**
- **Quiz gating**: Eligible users (≥7-day streak or admin) answer quiz before publishing; wrong answers show correct answer but don't block submission
- **Duplicate detection**: SHA-256 hash over 30 days; minimum group character limits enforced
- **Rollback on failure**: Group message deleted if DB save fails
- **New tables**: `report_drafts`, `dictionary_suggestions`, `quiz_questions`, `quiz_answers`, `themes`; `reports.theme_bonus`, `reports.message_id`
- **Admin panel**: Dictionary moderation (✅/❌), Quiz daily limit (±1, max 10)
- **i18n updates**: Rules, FAQ, Help now reference private AI workflow and `/dictionary`
- **Idempotent schema migrations**: `PRAGMA table_info()` checks before `ALTER TABLE ADD COLUMN`
- **Tehran timezone fixes**: Quiz daily limits use Asia/Tehran boundaries (not UTC)
- **Fisher-Yates shuffle**: Deterministic pseudo-random quiz option ordering

### v1.8 (review fixes)
- Copy detection used an ASCII-only hash that **dropped ä ö ü ß** (so "für" and "fr" matched). It is now Unicode-aware; existing reports are re-hashed automatically in the background
- A second report from the same member on the same day is answered with "already reported today" instead of "copy"; invalidated text can no longer simply be resubmitted
- Members who join with Telegram status `restricted` are now handled like any other join (invite check, member tracking, no double-counted seat)
- If the bot cannot create invite links in one group, the other groups of that level are still filled
- A database lock prevents two simultaneous requests from handing out the same seat
- Stale invite expiry no longer clears the level of someone who is already inside
- `/flag` and `/invalidate` also find yesterday's report (reviews right after midnight)
- Very long status grids (large exclusive groups) are split into several messages
- Optional webhook secret (`WEBHOOK_SECRET`) rejects forged updates
- Cron jobs honour `API_ROOT` like the webhook; bounded member cache; schema creation retries at most once a minute

### v1.7
- **Fix:** errors inside a webhook update no longer return HTTP 500 (Telegram retried the same failing update and could stall the bot). They are logged, reported to the admin and answered with 200
- **Fix:** commands such as `/help` were swallowed by the private-chat text handler
- Missing tables are created automatically at startup (no more failures after forgetting `schema.sql`)
- Admin messages are reported honestly: `/panel` and `/backup` tell non-admins their ID; `/id` for everyone; `ADMIN_ID` is parsed leniently
- Every successful action now gets a confirmation; every screen has a Back button
- Leave the queue / cancel an invite link (queue updates immediately)
- `/rules`, `/faq`, `/id`; commands are case-insensitive
- A new bot answer replaces the previous one of the same kind (status, ping, help, flags, report acknowledgements, notes, private screens)
- Status grid: ⚪️ before joining, ⭕️ today still open
- Admin broadcast to all users (preview, confirm, batched delivery)
- `/backup` as a restorable `.sql` file
- Personalised AI prompt: member's level and chosen language (English / Deutsch / پارسی)

### v1.6
- Support inbox: users contact the admin through the bot; admins read and reply in the panel
- New rules: reports don't have to be perfect – write, correct with AI, post the corrected version
- `/prompt` sends a ready-made AI prompt (works in private chat and groups)
- Open support messages shown in the daily admin summary

### v1.5 (performance)
- Bot info is cached, so Telegram's `getMe` is no longer called on every update
- Group and member registration: one batched DB write, once per warm instance (was two writes per message)
- Independent DB/Telegram calls now run in parallel (report checks, seat counting, language filter)
- Smart Placement enabled: the Worker runs close to the D1 database

### v1.4
- 1-week cooldown on seat requests after a missed-day kick

### v1.3
- Missed-day warnings and automatic removal (per-group limit, monthly reset)
- `/addgroup exclusive` for private groups with manual membership

### v1.2
- Level groups (A2, B1, B2/C1) with 10-student cap
- Queue, single-use 1-hour invite links, kick for uninvited joiners
- Private-chat onboarding with language choice and rules acceptance
- Button-based menus; weekly level change
- Admin panel (summary, excuses, character limit) and daily admin summary
- Streaks, leaderboard, 20:00 reminders
- Persian/Arabic filter with user ID and warning cleanup
- Auto-delete of join/leave messages; `/help` split into general and admin

### v1.1 (fixes)
- Daily report now at 00:00 Tehran (cron `30 20 * * *`)
- Reports were never saved (wrong hash call) – fixed
- `#Bericht` tag matching fixed
- Members are now registered on their first message
- The bot replies to every report attempt

### v1.0
- `#bericht` reports, 7-day status grid, excuses, flags and invalidation

---

## Limitations

- Users must press **Start** in the private chat before the bot can message them.
- Existing group members are not kicked when a group is registered; only new joins are checked.
- The language filter checks text messages (not captions or edited messages).
- Admin panel and admin help are in English only.
- Broadcasts are delivered in batches (about 35 users per minute) because of Cloudflare's per-invocation request limit.
- Restoring a backup is done from your computer with `wrangler d1 execute` (the Worker itself is not allowed to run thousands of queries).
- Telegram only lets bots delete messages younger than 48 hours, so very old answers can't be replaced.
- Copy detection covers the last 30 days and all members of the same group; text that differs only in punctuation, case or spacing counts as a copy.
- A broadcast reaches everyone who started the bot before it was queued; people who start it during delivery with a lower user ID may be missed.
- Cloudflare's free plan allows 50 outgoing requests per invocation, which is enough for groups of this size.
