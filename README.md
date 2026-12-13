# Strenger Lehrer v2.9.0 — deployment quick start

See [FIXES.md](FIXES.md) for the fixes, tests and remaining live checks. Existing D1 data and Worker name are retained. **Windows one-click deployment:** double-click `deploy.cmd` in this folder; it installs dependencies, runs tests, checks Cloudflare authentication and deploys. Manual alternative: run `npm ci`, `npm test`, then `npx wrangler deploy`. Send `/aitest` to your bot in a private admin chat after deployment. The first scheduled minute after deployment creates a version-stamped Persian release draft and sends each configured admin one review reminder; non-admin users receive the localized `/start` update notice. Do not initialize or overwrite the remote database again when upgrading an existing deployment. The runtime applies additive migrations automatically.

# ReportBot

A Telegram bot for German-learning groups, running on **Cloudflare Workers** with a **D1** database.
Members write daily reports in **private chat with AI assistance** — the bot revises drafts into natural German, shows a copyable revision plus a translation in the member’s selected translation language (German UI users choose Persian or English), gates publishing with vocabulary quizzes, and posts the attributed report to the assigned level group. The bot also manages **level groups** (A2, B1, B2/C1) with seat limits, a waiting queue and personal one-hour invite links.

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
- **Private chat workflow**: Tap **«Write report»**, send your draft (up to 3500 chars), the AI revises it into natural German for your level and shows a one-tap-copy monospace code block, a faithful translation in your selected language, feedback, and original/revised character counts before you can confirm.
- **Multi-provider AI cascade** with automatic failover:
  - **Reports & Translation**: **Groq → Cloudflare Workers AI → Claude → NVIDIA → Gemini → OpenRouter** (configurable via `AI_PROVIDER_ORDER`; Groq is first because it was verified working in the deployed bot)
  - **FAQ & Channel**: **Groq → Cloudflare Workers AI** (configurable via `AI_FAQ_PROVIDER_ORDER`)
- **Gated publishing**: Before posting, eligible users (≥7-day streak or admin) answer a **4-option vocabulary quiz** from admin-approved words. Wrong answers show the correct answer but **do not block** report submission.
- **Duplicate detection**: SHA-256 hash over the last 30 days of reports (all members).
- **Theme bonus**: Daily writing themes generated at midnight Tehran per level group. Reports aligned with the theme earn **+10 bonus points** (stored in `reports.theme_bonus`). The current theme and prompt are displayed when a member starts writing a report.
- **Group posting**: On confirmation, the bot publishes the finalized report with the author's clickable Telegram name and user ID.
- Days follow **Tehran time** (UTC+3:30, no DST).
- At **00:00 Tehran** the bot pins one 7-day status grid per group. It edits that same message automatically whenever a member posts a report or the admin excuses a day, then unpins/replaces it at the next midnight. Names are clickable and accompanied by IDs. The bot needs Telegram’s **Pin messages** permission for the pin action.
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
- Menu buttons: choose/change level · queue position · my streak · leaderboard · reminders on/off · language · contact admin · rules · Help. FAQ and AI Support are grouped inside the Help submenu; the old AI Prompt button has been removed.
- Every screen has a **Back** button, and every action is confirmed with a message.
- **Leave the queue** (or cancel an unused invite link) with one button; the queue and the seat are updated immediately.

### Vocabulary & 4-Option Quizzes (v2)
- **`/dictionary <word>`** or reply to a message with `/dictionary` — the AI shows the German headword with **Persian and English** meanings, generates quiz distractors internally, and forwards it to admins with **Approve**, **Reject**, **Check later** and **Edit** actions.
- Approved words are served as **4-option quizzes** before report publishing (configurable daily limit via admin panel).
- Wrong answers show the correct answer and **allow publishing** (quiz is not a blocker).
- After a report is published, the user receives one grouped list of suggested words/phrases. They can select item numbers or enter custom phrases that must occur in the posted report (maximum ten). Custom entries may be separated by commas or new lines. Admins review one grouped submission per report from **Words suggested**; approved entries become quiz vocabulary.

### Report comprehension (v2.9)
- Every published report can generate three open-ended German comprehension questions. Participants type answers in the private bot chat; the AI checks meaning rather than selecting from multiple-choice options.
- The report author can participate but is excluded from the public leaderboard. One attempt per question is stored; the group leaderboard ranks completed participants by correct answers and closes at Tehran midnight.

### Help submenu (v2.3)
- The main menu no longer contains separate FAQ or AI Support buttons.
- **Help** opens a submenu containing FAQ, AI Support, the help guide, rules and Contact admin.
- The retired AI Prompt button and `/prompt` handler have been removed from the current interface.

### Contact admin (support inbox)
- Users press **💬 Contact admin** (or `/support`) and write one text message.
- Admins receive it instantly with **Reply** and **Done** buttons, and it is stored in the **📥 Inbox** of the admin panel.
- Replies are typed in the private chat with the bot and delivered to the user in their language, with a button to answer back.
- Limit: 5 messages per user per hour. Text only.

### AI chatbot conversation log (v2.6)
- AI Support exchanges, AI report revisions/follow-ups, manual report translation retries, report vocabulary translations, and AI dictionary translations are saved with the user's name, Telegram ID, language, feature, provider, question and answer.
- Users are informed in AI Support and report-writing screens that the relevant AI conversations/content may be stored for admin review and service quality.
- Admin panel → **FAQ/AI Logs** → **Download Chatbot Logs (CSV)** sends a UTF-8 CSV containing the latest 10,000 AI exchanges (or all records if fewer), including AI Support, report revisions/translations and dictionary interactions.

### Broadcast, backup, FAQ (v2.3)
- **All private users**: admin panel → 📢 Broadcast → 👥 All private users. The preview shows the eligible recipient count; all configured admin IDs are excluded from recipients and the count.
- **Selected groups**: admin panel → 📢 Broadcast → 📢 One or more groups. Select any number of registered level/exclusive groups, preview the message and confirm. Persian/Arabic text is allowed because these are admin-authored outbound bot messages and are not processed by the incoming group-language filter.
- Broadcast jobs are delivered in bounded batches (about 35 recipients per minute), with progress and a completion report to the admin.
- **Backup**: `/backup` (or panel → 💾 Backup) sends a `.sql` file with all progress (members, reports, excuses, users, queue, settings…). Restore it with
  `npx wrangler d1 execute reportbot --remote --file=reportbot-backup-<date>.sql` (run `schema.sql` first on a new database). Keep a backup before bigger changes.
- **Announcement drafts**: admin panel → 📣 Announcements. The first opening prepares four Groq-first AI-reviewed drafts (Intro, v1.1–1.8 changelog, v2/v2.1 intro, and v2.3 changelog); Cloudflare AI is the fallback. Review each draft, edit it, and publish only when you press Post. The latest 10 non-publishing entries are retained, plus any entry currently being published. Channel posts use Telegram HTML formatting instead of visible Markdown asterisks.
- **Deployment notices**: each new Cloudflare Worker version is detected through the Version Metadata binding. Users receive a one-time notice in their saved language asking them to send `/start`; admins receive a private reminder linked to the new editable release draft. Channel posts always include the current semantic version.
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
| 📢 Broadcast | Choose all private users (admins excluded) or select one/multiple groups; preview + confirm |
| 💾 Backup | Send a backup file |
| 📊 Summary | Seats, pending links, queues, 24 h counters (also sent daily at 00:00) |
| 👥 Groups | List registered groups |
| ✏️ Character limit | Minimum report length per group (±50/±100) |
| 🟡 Excuse member | Excuse a member for today or yesterday |
| ⚠️ Missed-day limit | Days per month before removal (0 = off) |
| 🔁 Refresh queues | Expire links and refill seats now |
| 📚 Dictionary | Pending suggestions with meanings (fa/en/de) + Approve/Reject |
| 🎯 Quiz limit | Daily quiz limit per user (±1, max 10) |
| 📣 Announcements | Review, edit and publish the latest 10 channel drafts/posts |

Admins are the IDs in `ADMIN_ID` (comma-separated) plus chat admins for in-group commands.

---

## Setup

**Requirements:** Node.js 22.13 or newer, a Cloudflare account, a bot token from [@BotFather](https://t.me/BotFather).

```bash
# 1. install the locked dependencies
npm ci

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

**Local development:** create `.dev.vars` with `BOT_TOKEN=...` and `ADMIN_ID=...` (never commit it or include it in a ZIP or other distributable archive). If real credentials were included in a published archive or Git history, revoke and rotate them; removing the file from the latest revision does not remove older copies.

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
| Report retention | `RETENTION_DAYS` in `src/index.js` | 120 days |
| AI provider order (reports/translation) | secret `AI_PROVIDER_ORDER` | groq,cloudflare,anthropic,nvidia,gemini,openrouter,dahl,tokenrouter,tokenharbor |
| AI provider order (FAQ/channel) | secret `AI_FAQ_PROVIDER_ORDER` | groq,cloudflare,anthropic,nvidia,gemini,openrouter,dahl,tokenrouter,tokenharbor |
| AI per-provider timeout (ms) | secret `AI_TIMEOUT_MS` | 12000 |
| AI total timeout (ms) | secret `AI_TOTAL_TIMEOUT_MS` | 22000 |

### AI Provider API Keys (secrets)

The bot uses **two separate provider cascades** for different use cases:

#### Reports & Translation Cascade (via `AI_PROVIDER_ORDER`)
The bot tries configured providers in order, and skips absent secrets. Groq and Workers AI also work for reports and translations unless excluded by an explicit order:

| Secret | Provider | Example Model |
|---|---|---|
| `ANTHROPIC_API_KEY` | Anthropic Claude | `claude-sonnet-5-5` |
| `NVIDIA_API_KEY` | NVIDIA | `nvidia/nemotron-3.5-lightning-30b-a3b` |
| `GEMINI_API_KEY` | Google Gemini | `gemini-3.5-flash-lite` |
| `OPENROUTER_API_KEY` | OpenRouter | `openrouter/free` |

#### FAQ & Channel Announcements Cascade (via `AI_FAQ_PROVIDER_ORDER`)
| Secret | Provider | Example Model |
|---|---|---|
| `GROQ_API_KEY` | Groq | `openai/gpt-oss-20b` |
| *(native)* | Cloudflare Workers AI | `@cf/meta/llama-3.3-70b-instruct-fp8-fast` |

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

> Cloudflare Workers AI requires no API key — it uses the `AI` binding (enabled by `[ai]` with `binding = "AI"` in `wrangler.toml`).
>
> Deployment notices use `[version_metadata] binding = "CF_VERSION_METADATA"` in `wrangler.toml` to detect each uploaded Worker version.

**To add a secret:**
```bash
npx wrangler secret put GROQ_API_KEY
# paste your key when prompted
npx wrangler deploy
```

> Cloudflare Workers AI requires no API key — it uses the `AI` binding (enabled by `[ai]` with `binding = "AI"` in `wrangler.toml`).
>
> Deployment notices use `[version_metadata] binding = "CF_VERSION_METADATA"` in `wrangler.toml` to detect each uploaded Worker version.

---

## Scheduled jobs

| Cron (UTC) | Tehran time | Job |
|---|---|---|
| `30 20 * * *` | 00:00 | Post status grids, enforce missed days, clean old data, send admin summary |
| `* * * * *` | every minute | Expire links, fill queues and process one delivery queue (deployment notices, private broadcasts or group broadcasts) |
| `30 16 * * *` | 20:00 | Send reminders |

---

## Project structure

```
├── wrangler.toml        Worker, D1 binding, cron triggers, smart placement
├── schema.sql           All tables (CREATE IF NOT EXISTS)
├── scripts/gen-schema.mjs   Regenerates src/schema.js after editing schema.sql
└── src/
    ├── index.js         Webhook, group handlers, join checks, language filter, cron entry
    ├── private.js       Private-chat menus, onboarding, support inbox, announcement drafts, private/group broadcasts, backup command, admin panel
    ├── seats.js         Seats, queue, invite links, reminders, missed days, localized deployment notices and delivery queues
    ├── db.js            D1 queries
    ├── logic.js         Dates, report rules, grid, streaks, leaderboard
    ├── status.js        Pinned daily status report and in-place updates
    ├── i18n.js          fa / en / de texts, rules, FAQ, help and deployment notices
    ├── release.js       Semantic app version, Persian release notes and channel version footer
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
| `users` | UI language, optional translation language, rules accepted, level, last level change, reminders |
| `queue` | Waiting list per level |
| `invites` | Personal links and their status |
| `bot_state` | Small values (last warning message, missed-day limit, cooldowns, support/reply sessions, quiz_daily_limit) |
| `support_messages` | Support inbox |
| `broadcasts` | Private-user broadcast jobs and their progress (admin IDs excluded at delivery) |
| `group_broadcasts` | Group broadcast jobs with selected chat IDs and delivery cursor (v2.3) |
| `deployment_notices` | One localized `/start` update notice per Worker version (v2.3) |
| `announcement_drafts` | Latest 10 editable channel announcement drafts and published posts (v2.3) |
| `events` | Short-lived operational joins, leaves, kicks and links (for the admin summary) |
| `group_bans` | Per-group permanent admin bans and unban audit history |
| `analytics_events` | Durable, structured product events for future analytics; not auto-pruned |
| `report_drafts` | AI report drafts, translation, explanations and vocabulary preview (v2.4) |
| `report_word_batches` | One grouped user-selected word submission per report, awaiting admin review (v2.4) |
| `ai_support_logs` | Durable Q&A audit trail for AI Support, FAQ answers, report revisions/translations, dictionary and group translation (v2.6/v2.8) |
| `translation_usage_events` | Atomic group-translation quota reservations, pruned after 24 hours (v2.7.2) |
| `dictionary_suggestions` | User-suggested words with fa/en/de meanings + distractors (v2) |
| `quiz_questions` | 4-option vocabulary quizzes before report publishing (v2) |
| `quiz_answers` | User quiz answers (correct/incorrect) (v2) |
| `themes` | Daily writing themes per group (v2) |

---

## Changelog

### v2.6 (deployment release drafts and complete AI conversation exports)
- Every new Cloudflare Worker deployment creates a Persian release-note draft with the exact app version and release notes from `src/release.js`.
- Each configured admin receives one private reminder per deployed Worker version with a button opening that release draft. Nothing is published automatically.
- Announcement previews and channel posts include a `نسخه ربات: vX.Y` footer; release drafts are kept at the top of the announcement list.
- Every channel announcement post/update is version-stamped.
- Expanded downloadable AI logs to include AI Support Q&A, initial report revisions, follow-up report revisions, dictionary translations and report vocabulary translations. CSV includes interaction feature, user identity, language, provider, message and response.
- Report-writing screens disclose that AI report drafts, revisions and translations may be stored for admin review and service quality.
- The official public bot/channel name is **Strenger Lehrer**; the incorrect Persian transliteration is removed from bot identity prompts and announcement templates.


### v2.6 admin panel and user-facing AI output
- Admin landing page is reduced to Broadcast/Announcements, Inbox/Words suggested, Groups & Backup, and Settings. Limits, queue refresh, rules/text editing, FAQ/AI logs, diagnostics, dictionary and vocabulary tools live in Settings.
- Summary and group overview share one screen with the backup action.
- Contact Admin is shown only in Help; AI Support has no direct-contact duplicate and is available to admin accounts without learner onboarding.
- AI-generated text is normalized to Telegram HTML, with Markdown asterisks removed. No temporary AI "Thinking" message is sent.
- Groq/Cloudflare support prompts and the FAQ/channel context are restricted to ordinary user features. Admin-only questions receive a fixed user-safe response.
- Release notes and public channel update drafts include only user-facing changes; admin operations, logs, backups and exports are excluded.
- After a personal group invite is successfully used, the invite message is deleted and the user's private menu is refreshed. The announcements-channel onboarding link panel is deleted when the user confirms membership.

### v2.5.1 (dictionary checklist and clean chat)
- Replaced typed dictionary item numbers with individual selectable buttons, Select all/Deselect all, and a Write your own flow. Custom entries must appear in the report; suggested + custom entries share a strict five-word limit.
- The dictionary prompt is edited in place as users select words. Submission creates one grouped admin inbox item per report.
- Removed Telegram's automatic group pin-notification service message while keeping the daily status report pinned.
- Added a D1-backed temporary-message cleanup queue. Temporary confirmations are deleted after about 30 seconds or sooner when the user starts another action; next-action errors disappear on the next action. A minute cron is the fallback.
- Slash-command messages are deleted before command handlers respond. Original user reports, revised report content, translations, published reports, support conversations and actual broadcasts are retained.
- Removed report loading indicators after AI processing. After publication, the feedback/character-count review summary is deleted while the original report, revised text and translation remain.
- The previous evening's reminder is deleted at midnight Tehran. Deployment update notices are deleted when the user presses `/start`.
- Replaced the previous backup document and its confirmation only after a new backup was successfully sent.
- Replaced stale panels instead of leaving multiple menus in the chat. Temporary broadcast completion and simple confirmation messages are cleaned up.
- Added an additive `message_cleanup` D1 table; existing reports, users, queues, settings and other data are preserved.


### v2.5.0 (conditional menu and Settings)
- Added **Change level** to **Settings** as well as retaining the main-menu shortcut; the Settings level picker returns to Settings.
- Actual level-group members no longer see **Queue position**.
- Users waiting in the queue see **Queue position**, but not **Write report**, **My streak**, or **Leaderboard**.
- **Write report**, **My streak**, and **Leaderboard** are shown to active group members who are not queued.
- Main-menu visibility is derived from actual group membership and queue records, not only the user's saved level selection.


### v2.4.1 (menu and onboarding UX)
- After a user selects a level, **Write report** is the first, full-row main-menu action.
- Removed the standalone **Today's theme** button; the current level group's theme and prompt are now shown when the user starts a report.
- Moved reminder toggling and language selection into a dedicated **Settings** screen. Language changes return to Settings.
- Moved **Contact admin** and **Rules** out of the main menu; both remain in Help.
- The mandatory announcements-channel prompt and its “not joined” reminder now show English and Persian together, regardless of the user's selected language.


### v2.4 (report workflow, live status and learning vocabulary)
- **Translated report preview**: AI returns the revised German text and a faithful translation in the user's selected language (Persian, English or German). If translation is missing, a separate translation fallback/retry is attempted; confirmation stays unavailable until a translation is ready.
- **Copy and iterative revision**: the German revision is sent in a Telegram `<pre>` block with the client's native copy control. “Revise with instructions” now uses the latest revised text, not the original draft.
- **Length feedback before confirmation**: previews show source and revised character counts plus the group's minimum. The Confirm button is hidden until the revised report meets the minimum.
- **Report attribution**: published reports show the author's clickable Telegram name and ID. `/flag` and `/invalidate` now resolve the actual report by its stored bot-message ID, not the bot account's Telegram sender ID.
- **Live pinned status**: one daily status message is pinned per group at midnight Tehran, edited after each report or excuse, and replaced at the next midnight. The grid shows clickable member names and IDs.
- **User-selected vocabulary**: after posting, the user gets one list of report-derived words/phrases, may select numbers or submit exact phrases from the report, and can suggest at most five. Persian/Arabic digits and separators are accepted.
- **Grouped word review**: admins receive one notification per report and can review the whole list in one message. Approving a batch adds all entries to the quiz dictionary; rejecting marks the batch rejected.
- **AI Support logging**: successful AI Support questions and answers are stored with user identity, language, provider and timestamp. Admins can download up to the latest 10,000 records as CSV (automatically reduced if needed to fit Telegram’s file limit) from FAQ/AI Logs. Users are informed about this logging in the AI Support intro.
- **Database migrations**: add report translation, member first names, grouped report-word batches and AI Support audit logs. All changes are additive and included in `/backup`.

### v2.3 (AI, announcements, broadcast and deployment UX)
- **AI diagnostics**: `/aitest` lists working providers first with ✅ and all failed/unconfigured providers below with ❌; provider errors remain sanitized.
- **Help navigation**: FAQ and AI Support moved into a Help submenu; removed the AI Prompt main-menu button and legacy `/prompt` handler.
- **Announcement draft manager**: replaced one-click/initial posting with four Groq-first AI-reviewed editable drafts (Intro, v1.1–1.8, v2/v2.1, v2.3). Drafts are previewed and edited before posting; latest 10 draft/published entries are retained. Telegram channel posts are converted to Telegram HTML to avoid visible Markdown asterisks.
- **Private-user broadcast**: recipient counts and delivery exclude all IDs in `ADMIN_ID`.
- **Group broadcast**: select one or multiple registered level/exclusive groups, preview and confirm; Persian/Arabic is allowed in admin-authored outbound messages.
- **Deployment update notice**: added Cloudflare Version Metadata binding; each new Worker version queues a localized notice asking users to send `/start` to refresh the private chat.
- **Database**: added `announcement_drafts`, `group_broadcasts` and `deployment_notices` tables; the delivery scheduler processes one queue per minute to stay within outbound request limits.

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
- Deployment notices, private-user broadcasts and group broadcasts share one delivery queue. Only one batch of up to 35 recipients is processed per minute; pending deployment notices have priority.
- Restoring a backup is done from your computer with `wrangler d1 execute` (the Worker itself is not allowed to run thousands of queries).
- Telegram only lets bots delete messages younger than 48 hours, so very old answers can't be replaced.
- Copy detection covers the last 30 days and all members of the same group; text that differs only in punctuation, case or spacing counts as a copy.
- A broadcast reaches everyone who started the bot before it was queued; people who start it during delivery with a lower user ID may be missed.
- Cloudflare's free plan allows 50 outgoing requests per invocation, which is enough for groups of this size.


## v2.3 AI provider and product updates

- NVIDIA uses `nvidia/nemotron-3.5-lightning-30b-a3b`.
- OpenRouter uses the maintained `openrouter/free` router; the old `openrouter/free` override is auto-migrated.
- Anthropic uses `Authorization: Bearer` and API version `2026-10-21`. If the key still returns HTTP 401, replace the Cloudflare `ANTHROPIC_API_KEY` secret.
- `/aitest` sorts working providers first with ✅, all failures and unconfigured providers at the bottom with ❌.


## Historical announcement draft recovery (v2.6)
- Adds two editable Persian v2.1 public-facing drafts: AI-assisted report writing/vocabulary practice, and Help/FAQ/AI Support plus localized update notices.
- Admin-only features visible in the historical screenshot (broadcast controls, announcement management, internal approval, provider chain and data administration) are deliberately excluded from channel drafts.
- Historical draft seeding runs once. The existing announcement table continues to retain only the latest ten drafts; old drafts are deleted rather than recreated on every menu open.
- Each historical draft preview and publication uses its own version footer (v2.1, v2.3, v1.1–1.8, etc.), not the currently deployed version.


## v2.7 — Channel announcements and group translation

- Admins can create a custom channel announcement from the Announcements manager: send the message, review the saved Telegram-HTML preview, edit it if needed, and publish it as Strenger Lehrer. New drafts are inserted into the existing latest-10 manager.
- Admins can delete an announcement entry from the bot manager. This deletes only the D1 draft record; it does not delete or edit an already-published Telegram channel message. Drafts currently being published are protected from deletion.
- In groups, `/translate` can be used as a reply to a text/caption message or followed by a word/phrase. The result includes both Persian and English translations, regardless of the user's interface language.
- Short words and phrases (up to 120 characters) include a `📚 /dictionary` button. Pressing it submits the original German term through the existing dictionary suggestion workflow for admin approval; no retyping is required. Longer message translations omit this button rather than silently truncating the text.
- Group translation requests and responses are included in the downloadable chatbot interaction log, including cached answers.

## v2.7.2 — Delivery, quota and announcement reliability

- Private-user and group broadcasts now send sequentially and stop at the first Telegram 429 response. The saved cursor remains on that recipient/group, so later recipients are not sent ahead of the cursor and duplicated on the next cron tick.
- Group-translation minute, hour and day limits are reserved with one conditional D1 insert. Concurrent requests can no longer overwrite JSON counters and exceed the configured limits. Active v2.7 JSON counters are migrated once, usage events older than 24 hours are cleaned up by the daily maintenance task, and the new table is included in database backups.
- Announcement retention keeps all rows currently marked `posting`, plus the ten newest non-posting drafts. In-flight posts remain visible in the manager and cannot be pruned while Telegram publication is running.
- One-time onboarding consent now explains data collection and configured AI processing in the bilingual Rules & Data PDF. Feature-level privacy popups (including the old first-use `/translate` notice) are removed; the bot checks consent before processing a request.
- The README now documents the actual default AI provider order and the Node.js version required by the built-in SQLite test runner.


## v2.9.0 — Comprehension, dictionary and translation hotfix

- Fixed the `undefined` comprehension headings by making the shared translation helper support both localized objects and literal strings. Report authors may answer their own comprehension questions, but are excluded from the public leaderboard.
- New comprehension questions are open-ended: learners type answers in private chat and an AI grader checks semantic correctness against the report. Any still-open legacy multiple-choice quiz is converted to typed answers when first opened. The three questions remain open until Tehran midnight.
- Vocabulary selection now accepts up to ten entries. Custom words may be separated with commas or new lines, and useful German idioms quoted in AI feedback are added to the suggestions when they occur in the revised report.
- Dictionary suggestions now include **Approve**, **Reject**, **Check later** and **Edit** actions. Editing regenerates Persian and English translations. The German headword is shown with Persian and English meanings only; the redundant German definition is not displayed.
- The dictionary shortcut from a translated sentence extracts a useful German headword/idiom instead of submitting the entire sentence.
- Added the missing **Admin panel** return button after approving/rejecting report-word batches.
- Revised reports are now sent in a Telegram `<pre>` monospace block to restore the native one-tap copy affordance.
- Release-review reminders are removed when opened. All tracked onboarding Rules PDF messages are deleted after the user accepts the rules; the PDF remains available from the Rules section. Removed the unnecessary “English first, Persian second” caption wording.
- Group `/translate` now returns both Persian and English. Long results are split into two messages rather than truncated.

The only D1 schema change is an additive `answer_text` column on `report_comprehension_answers`. Existing multiple-choice answer history remains readable; existing users, reports, dictionaries, groups, queues, settings and logs are preserved. No new database or provider migration is included.

## v2.8.2 — Translation dictionary build-warning cleanup

- Removed four duplicate top-level translation keys from `src/i18n.js` (`b_faq`, `b_leave_queue`, `b_resend`, `b_cancel_invite`). The original definitions and their English, German and Persian wording are preserved; the redundant later copies were identical.
- Added a regression test that scans the main translation dictionary and fails if a top-level translation key is defined more than once.
- Updated `package.json`, `package-lock.json`, Worker release metadata and the release-note draft to `2.8.2`.
- No database schema, stored data, bot behavior, language preference, or Cloudflare configuration changes are included in this patch.

## v2.8.1 — Consent onboarding, comprehension quizzes and release reliability

- First-time onboarding sends the English/Persian Rules & Data PDF after the user chooses their bot language. The explanation and buttons use that selected language; existing English, German and Persian interface choices are preserved.
- The acceptance button records the document version and timestamp in D1 and is required before bot features can be used. Repeated feature-level privacy popups are removed.
- Rules includes a withdrawal flow: users see the consequences again and must type an exact confirmation sentence. Access is disabled, active invitations/queues are cancelled, and the user is removed from learning groups. Earlier records are not automatically deleted and remain subject to the stated maximum two-year retention period.
- Each published report can receive three AI-generated German reading-comprehension questions. Participants answer privately one by one through the group Answer button; one attempt per report is recorded, scores are ranked by correct answers, and the group button is removed at Tehran midnight.
- Dictionary replies consistently show the exact original German word plus Persian and English translations.
- Deployment reminders use an atomic D1 claim with a retry lease, configured admin IDs are deduplicated, and admins are excluded from the generic user update batch so they receive only the review reminder.
- The scheduled maintenance path enforces the two-year ceiling for retained personal activity records while preserving the existing shorter cleanup periods. Minimal access-control records for an active bot/group ban remain while needed to enforce the restriction; inactive ban history is purged at the two-year ceiling.

## v2.8.0 — Group isolation, AI FAQ, persistent logs and moderation

- Fixed the announcement-channel report incident. The old `chat_member` handler recorded channel subscribers as group members; the midnight job then iterated all generic chats and published a channel status grid with no matching group reports. Channel updates are now ignored, scheduled reports use only registered level groups, and Telegram's `getChat` type is checked before sending. Legacy announcement-channel membership/group rows and the stale bot-generated status post are cleaned up while historical report rows are retained. Exclusive-group reports continue to use that group's own member/report history.
- Rebuilt FAQ as an AI-powered beginner FAQ: AI Support is the first action, followed by ten common questions, then **Ask your question**. Selecting a question sends it through AI Support. The exact question and answer are saved in `ai_support_logs`; if the audit write fails, the answer is withheld rather than silently delivered without a log.
- German UI users must select Persian or English as their translation language. The choice is stored separately in `users.translation_lang`, survives later UI-language changes, and is used for report translations and group `/translate`; AI explanations remain in the selected UI language.
- Added admin-only `/kick` and `/unban` commands. Manual bans are permanent per group, active invites are revoked, queue entries are removed, and the bot refuses to reissue an invite or accept a rejoin until the ban is lifted. Existing automatic missed-day kicks remain temporary.
- Announcements now has three entry actions (write, drafts, admin panel). The drafts screen shows the five newest items; the existing saved-draft retention is unchanged so hiding older drafts does not delete them.
- Added durable `analytics_events` and `group_bans` tables. AI Q&A logs, dictionary suggestions, group bans and analytics are included in database backups. Schema changes are additive; Worker deployments do not delete D1 data.
- Updated rules and renamed Help guide to Command guide. Regular users no longer see admin-only commands in the command guide.

### Database persistence notes

Cloudflare D1 remains the configured database. The Worker deployment updates code; it does not recreate or clear the D1 database. `ensureSchema()` applies additive `CREATE TABLE IF NOT EXISTS` / `ALTER TABLE ADD COLUMN` migrations. AI Q&A is stored in `ai_support_logs`; dictionary submissions are stored in `dictionary_suggestions`; durable future analytics are stored in `analytics_events`. Create and download a fresh `/backup` SQL export before each deployment and keep periodic exports somewhere outside Telegram. Workers Free currently includes 7 days of D1 Time Travel (point-in-time recovery), but that is not a substitute for long-term exported backups. Do not run a remote database delete/reset when deploying an update.


### Free-tier capacity and alternatives (checked December 2026)

- **Current choice: Cloudflare D1.** On Workers Free, D1 currently allows up to 500 MB per database, 5 GB total account storage, 5 million rows read/day, 100,000 rows written/day, and 50 D1 queries per Worker invocation. D1 is the best fit for this Worker because the project already uses the native D1 binding and additive SQL migrations. If a daily query quota is exceeded, queries fail until the UTC reset; stored data is not deleted. Workers Free also currently includes 7 days of D1 Time Travel for point-in-time recovery. Monitor the database's Row Metrics and storage in the [Cloudflare dashboard](https://dash.cloudflare.com/).
- **Turso Free** is a possible future alternative: its current pricing page lists 5 GB storage, 500 million monthly row reads, 10 million monthly row writes and 100 databases. It is SQLite/libSQL-oriented, but this Worker would still need a new connection layer instead of the native D1 binding and a full SQL/runtime re-test. Its pricing page currently also displays a notice that Turso is joining Supabase, so I would not migrate without reviewing the product roadmap first.
- **Supabase Free** currently lists a 500 MB database, 50,000 monthly active users and 5 GB egress. Free projects may pause after a week of low database activity, and automatic daily backups are a paid-plan feature. That makes it a less attractive fit for a production Telegram bot unless you specifically need managed Postgres features.

Official plan references: [Cloudflare D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/), [D1 limits](https://developers.cloudflare.com/d1/platform/limits/), [Turso pricing](https://turso.tech/pricing), [Supabase pricing](https://supabase.com/pricing), and [Supabase free-project pausing](https://supabase.com/kb/faqs/platform/free-project-pausing).

No database provider is changed by v2.8. The actual usage of your Cloudflare account was not accessible from this local project, so compare the dashboard's real Row Metrics/storage before deciding whether D1 is approaching its limits. A migration should be considered only after reviewing that usage and preparing a tested export/restore plan.
