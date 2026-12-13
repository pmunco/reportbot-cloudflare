# Strenger Lehrer v2.9.0 — hotfix

## v2.9.0 changes

- Fixed `undefined` comprehension headings: `t()` now accepts both language maps and literal string entries.
- Replaced newly generated four-option comprehension quizzes with three open-ended German questions. Learners type answers in private chat; an AI grader checks semantic meaning against the report and records the submitted text in D1. Any still-open legacy multiple-choice quiz is converted to typed answers when first opened.
- Report authors may participate in their own comprehension quiz, but their results are excluded from the public group leaderboard.
- Added `answer_text TEXT` to `report_comprehension_answers` through an additive, idempotent D1 migration. Existing `selected_index` history is retained for old quizzes.
- Raised the report vocabulary selection cap from five to ten. Comma-separated and newline-separated custom words are accepted. Quoted idioms and phrases mentioned in AI feedback are prioritized in suggestions when they occur in the revised report.
- Added **Check later** and **Edit** to admin dictionary suggestion messages. Editing re-translates the corrected German headword into Persian and English. The visible dictionary suggestion now shows only the German headword, Persian meaning and English meaning; the German definition remains stored internally for quiz generation.
- The `/translate` dictionary shortcut extracts a useful German word/idiom from a full source sentence rather than adding the whole sentence.
- Added an **Admin panel** return button after report-word batch approval/rejection.
- Revised report previews use Telegram `<pre>` markup for the native monospace copy affordance.
- Opening a release review reminder removes that one-shot reminder message. The onboarding flow tracks all sent Rules PDF message IDs and deletes them after explicit acceptance. The redundant language-order wording was removed from PDF captions and admin descriptions.
- Group `/translate` now generates both Persian and English translations in one AI request, caches each language separately, and logs both. Long results are split into separate messages rather than truncated.
- Removed a duplicate inactive-ban cleanup statement discovered during source review.

## v2.9.0 verification

- Regression suite: **109/109 passed** using temporary test-only grammY and Luxon stubs.
- JavaScript syntax checks: all `src`, `scripts` and `tests` files passed.
- SQLite D1 schema and typed-answer persistence were exercised with Node's built-in `node:sqlite`.
- `npm ci` timed out in this environment; the temporary dependency stubs are not included in the release ZIP. Run `npm ci` and `npm test` on your machine before deployment.
- No live Telegram API, real Cloudflare AI binding, production D1 database or Cloudflare deployment was tested.
- No production data was changed or deleted.

The upgrade is additive. Keep the existing Cloudflare D1 binding/database ID and Worker secrets. No provider migration, remote reset or production deployment was performed.

# Strenger Lehrer v2.8.2 — translation dictionary warning cleanup

## v2.8.2 changes

- Fixed all four duplicate top-level keys in `src/i18n.js`: `b_faq`, `b_leave_queue`, `b_resend`, and `b_cancel_invite`.
- The duplicate values were identical to the earlier values. The earlier definitions are retained; only the redundant later declarations are removed, so no user-facing translation text or behavior changes.
- Added a regression test to prevent duplicate top-level translation keys from returning.
- Updated `package.json`, `package-lock.json`, `src/release.js`, README and release notes to version `2.8.2`.
- No D1 schema or data changes, no configuration changes, and no provider migration.

## v2.8.2 verification

- Regression tests: 102/102 passed with temporary test-only grammY and Luxon stubs.
- JavaScript syntax checks: all source, test and script files passed.
- Source module import smoke test: 16/16 passed with temporary test-only stubs.
- The translation dictionary scan found 217 top-level keys and zero duplicates.
- `npm ci` timed out in this environment, so a real Wrangler/esbuild bundle was not run. The temporary stubs are not included in the release ZIP. Run `npm ci` and `npm test` locally before deployment.
- No production D1 operation or Cloudflare deployment was performed.

## v2.8.1 changes

- First-run consent: after language selection, the bot sends the English-then-Persian Rules & Data PDF and a localized explanation. The user must press the explicit acceptance button; the accepted rules version and timestamp are stored in D1. No forced language migration was added.
- Removed feature-level privacy popups. Translation, report writing and AI Support remain behind the one-time consent gate, while their interactions continue to be logged as disclosed in the PDF.
- Added Rules → Withdraw consent. Users see the consequences twice and must type the exact localized confirmation sentence. Processing disables bot access, cancels queues/invites, records the withdrawal and attempts to remove the user from all learning groups. Previously collected data is not automatically deleted.
- Added a three-question German reading-comprehension quiz after each published report. The group post contains one Answer button and the three question prompts; each participant answers sequentially in private chat, once per report. Completed scores update the group leaderboard, ordered by correct answers. Cron closes quizzes at Tehran midnight and removes the Answer button.
- Dictionary output shows the exact original word with Persian and English translations; the word and translations remain stored in D1.
- Admin deployment reminders use the existing atomic D1 state claim/lease to avoid duplicates under overlapping cron executions. Configured admin IDs are deduplicated and admins no longer receive the separate generic user update message.
- The existing D1 cleanup job enforces the two-year maximum for retained personal activity records. Existing shorter retention windows remain unchanged. Minimal access-control records for an active bot/group ban remain only while needed to enforce that restriction; inactive ban history is purged at the two-year ceiling.

All schema changes are additive. The current Cloudflare D1 binding/database ID is unchanged; no provider migration, remote reset or production deployment was performed.

## v2.7.2 changes

- Broadcast delivery is sequential for both private users and groups. A Telegram 429 stops the current run without advancing past the rate-limited recipient, preventing successful later recipients from being resent on the next cron tick.
- Group translation quota checks and increments are now one atomic conditional D1 insert. The existing 10/minute per-user, 50/hour per-group and 200/day per-user limits remain unchanged. Active v2.7 JSON counters are migrated once into the new table, old usage events are pruned daily, and the new table is part of SQL backups.
- Announcement retention protects every `posting` row and retains the ten newest non-posting drafts. In-flight announcements also remain visible in the manager.
- The original first-time group-translation privacy notice was superseded and removed in v2.8.1; the bilingual Rules & Data PDF is now the one-time disclosure before bot use.
- Version metadata, README, lockfile and release notes are updated to `2.7.2`.

The upgrade is additive: it creates `translation_usage_events` and its indexes. Existing users, reports, queues, settings, announcements and other D1 records are not dropped or recreated.

## Upgrade your existing Cloudflare deployment

1. Back up the current D1 database (for example via the existing admin `/backup` command, or Cloudflare D1 export). Keep your existing Worker name, D1 database ID and webhook URL. The ZIP preserves the uploaded configuration; do not create another database or run destructive restore commands.
2. Extract into a clean folder. On Windows, double-click `deploy.cmd` in the project root for one-click install, tests, Cloudflare login check and deployment. Use Node.js 22.13 or newer. Manual alternative:

   ```sh
   npm ci
   npm test
   npx wrangler whoami
   npm run deploy
   ```

3. Existing Cloudflare secrets are not bundled. If they are already set on this Worker, keep them. If required, set `BOT_TOKEN`, `ADMIN_ID`, and `WEBHOOK_SECRET` using `npx wrangler secret put NAME`. Keep the Telegram webhook's secret token consistent with the Worker. Cloudflare Workers AI is now bound in `wrangler.toml`; a separate AI key is not needed for this provider, but inference depends on your Cloudflare account's access and limits.
4. Optionally add an external provider, e.g. `npx wrangler secret put GROQ_API_KEY`. Other existing provider keys are supported: `ANTHROPIC_API_KEY`, `NVIDIA_API_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `DAHL_API_KEY`, `TOKENROUTER_API_KEY`, `TOKENHARBOR_API_KEY`. Model overrides are `ANTHROPIC_MODEL`, `NVIDIA_MODEL`, `GEMINI_MODEL`, etc.; the native override is `CLOUDFLARE_MODEL`. These overrides take precedence over the new defaults. Known retired v2 overrides for NVIDIA and OpenRouter are automatically migrated in this version. Other overrides remain respected. In Cloudflare Workers → Settings → Variables and Secrets, use `NVIDIA_MODEL=nvidia/nemotron-3.5-lightning-30b-a3b`, `OPENROUTER_MODEL=openrouter/free`, `GEMINI_MODEL=gemini-3.5-flash-lite`, and `CLOUDFLARE_MODEL=@cf/meta/llama-3.3-70b-instruct-fp8-fast` if you want to set them explicitly.
5. Send `/aitest` to the bot in private from an authorized admin account, or select **Admin panel → AI connection test**. This sends a harmless JSON prompt to each configured provider. Verified providers are listed first with ✅; all failed and unconfigured providers appear at the bottom with ❌. Check both JSON and text workflows manually after deployment.
6. Within the first scheduled minute after deploy, open the private admin reminder and review the new `🚀 Changelog v2.8.2` draft. Edit if needed and press **Post** to publish it; the bot never auto-publishes release notes.
7. If old `AI_PROVIDER_ORDER` or `AI_FAQ_PROVIDER_ORDER` variables are set, those explicit lists still take precedence over the new defaults. The default report/translation order now starts with the verified Groq connection, then Cloudflare, followed by the optional providers. If you have an explicit old order configured, update it to `groq,cloudflare,anthropic,nvidia,gemini,openrouter` or remove the override. Only list providers you trust to process learner data. Unconfigured providers are skipped.

## Fixed

- Missing native Workers AI binding; default report and FAQ routes now include all supported configured providers as fallbacks. Explicit orders retain control.
- Provider defaults refreshed against current provider catalogs: Anthropic `claude-sonnet-5-5`; NVIDIA `nvidia/nemotron-3.5-lightning-30b-a3b` (the previous Llama 3.3 free NIM endpoint is deprecated); Gemini `gemini-3.5-flash-lite`; Cloudflare `@cf/meta/llama-3.3-70b-instruct-fp8-fast` (the previous Llama 3.1 model is deprecated); OpenRouter retains `openrouter/free`. Existing `*_MODEL` or `*_URL` overrides still take precedence, so remove stale overrides or set them to current values.
- Plain text versus JSON requests and parsing corrected for support, announcements, report revision, translation, dictionary and themes. JSON object validation happens inside failover; malformed responses no longer end a cascade prematurely. HTTP 400/422 on compatible JSON-mode endpoints triggers a prompt-only retry.
- Bounded per-provider and total timeouts; native AI binding timeouts are enforced without putting an AbortSignal in the model input. Provider diagnostics now include a short sanitized API error message while redacting common credential formats; response bodies, prompts and credentials are not logged.
- Telegram update handling acknowledges promptly and uses Cloudflare `waitUntil` instead of the original default 10-second grammY webhook deadline. The default total AI budget is 22 seconds; Cloudflare permits up to 30 seconds after acknowledgement, so avoid raising the budget for interactive requests. This is best-effort, not a durable queue.
- D1 helper calls fixed for FAQ, chat history, bans, abuse logs, custom rules, vocabulary suggestions, and translation tracking. Report-draft inserts use positional D1 bindings, with additive migrations for explanations and vocabulary. Schema initialization waits for completion and safely handles already-existing columns.
- Translation cache scoped by chat and message, with 24-hour expiry; previously identical Telegram message IDs in different chats could reuse the wrong translation. Telegram messages no longer treat arbitrary AI translation output as HTML.
- Report preview preserves long content and sends explanations separately; vocabulary notification failure no longer suppresses the preview. Long text splitting no longer drops the tail of a long line.
- Admin FAQ, announcement, vocabulary, rules and settings submenus no longer intercept their own action callbacks. AI support, reporting and human support modes no longer compete after explicitly switching modes. Support topic relevance is handled by the existing AI instructions rather than blocking legitimate German questions with a keyword-only filter; abuse checks now examine user input rather than the bot's own replies.
- Added admin-only `/aitest` and regression tests.

## Verification

Previous v2.5.0 local Node 22 tests: 40/40 pass. v2.5.1 verification is recorded below. Tests use mocked AI/Telegram responses and a SQLite adapter; the delivery-queue unit tests use temporary import stubs for external modules that are not invoked by those tests. Live API credentials, Telegram permissions, a full dependency installation and a real Wrangler deployment were not verified in this environment. The uploaded `.dev.vars`, local `.wrangler` data, `node_modules` and `.git` history are deliberately excluded; existing remote secrets and production D1 data are not changed by this archive.

## Remaining account-side actions

- **Anthropic HTTP 401:** The source now uses Anthropic's recommended `Authorization: Bearer` header, current API version `2026-10-21`, and active `claude-sonnet-5-5` model ID. The screenshot's 401 means Anthropic rejected the stored credential; a code change cannot repair an invalid or expired key. Create/verify an active Claude Developer API key in Anthropic Console, then replace the Worker secret with `npx wrangler secret put ANTHROPIC_API_KEY`. Never paste the key into chat or commit it.
- **OpenRouter HTTP 404:** The default `openrouter/free` model and `/api/v1/chat/completions` endpoint are currently documented. The revised diagnostics now show the provider's sanitized error body. The default is now OpenRouter's maintained `openrouter/free` router. The retired `openai/gpt-oss-20b:free` override is automatically migrated to `openrouter/free`; a deliberate paid model override remains respected. Do not silently switch to a paid model.
- **Provider secrets:** A code update cannot repair revoked or invalid provider credentials. Keep keys in Cloudflare Secrets, not in this ZIP or chat.

## Manual production checklist

- `/aitest`: at least one configured provider reports OK and is in each intended family order. If Anthropic returns 401, replace `ANTHROPIC_API_KEY` in Cloudflare with a valid active Anthropic Console API key; never paste it into chat. If OpenRouter returns 404, inspect the new sanitized message: `No endpoints found` means the model currently has no eligible route; a different message may indicate a stale `OPENROUTER_URL` or a custom `OPENROUTER_MODEL` override.
- In a joined level group, open **Write report** in private: submit a suitable draft, see correction/feedback/explanations, revise, then confirm and verify group posting.
- Ask AI support a German grammar question, then a follow-up; clear chat and return to menu.
- Use `/dictionary Haus`, approve as admin, and check eligible quiz flow.
- Reply to a German message with `/translate-e` and `/translate-f`; test distinct chats.
- In Admin panel, test FAQ add/edit/delete and an individual announcement (this actually posts to the channel). Multi-announcement initialization may exceed the Worker waitUntil limit; use the individual buttons if necessary.
- Inspect `npx wrangler tail` if any feature fails. A 401/403 usually indicates missing or invalid access, 404 often indicates a model or endpoint problem, and 429 indicates quota or rate limits. Native provider failures now include a short sanitized detail in `/aitest`; also check Cloudflare Workers AI logs and account limits if Cloudflare still fails.

Official references: https://developers.cloudflare.com/workers-ai/configuration/bindings/ ; https://developers.cloudflare.com/workers-ai/features/json-mode/ ; https://developers.cloudflare.com/changelog/post/2026-11-05-planned-model-deprecations/ ; https://docs.api.nvidia.com/nim/reference/llm-apis ; https://ai.google.dev/gemini-api/docs/pricing ; https://openrouter.ai/docs/api/api-reference/chat/send-chat-completion-request ; https://platform.claude.com/docs/en/about-claude/model-deprecations ; https://platform.claude.com/docs/en/api/errors


## Version 3 changes for the latest live diagnostics

- NVIDIA default moved from the retired `nvidia/nemotron-3-nano-30b-a3b` to `nvidia/nemotron-3.5-lightning-30b-a3b`, which is listed in NVIDIA's current NIM LLM API catalog. The exact retired v2 override is also auto-migrated.
- OpenRouter default moved from the unavailable `openai/gpt-oss-20b:free` variant to the maintained `openrouter/free` router. The old exact free-model override is migrated automatically; paid overrides are not silently changed.
- Anthropic requests now use the recommended `Authorization: Bearer` header and API version `2026-10-21`. A 401 is reported as a rejected/expired/wrong-type key; replace the Cloudflare `ANTHROPIC_API_KEY` secret with a valid Claude Developer API key.
- `/aitest` and the admin-panel diagnostic now sort successful providers first (✅), with all failed and unconfigured providers grouped at the bottom (❌).
- Added regression coverage for NVIDIA model ID, OpenRouter old-override migration, Anthropic headers, and diagnostic sorting.


## v2.3 product and workflow changes

- Main menu: removed the AI Prompt button; FAQ and AI Support are now inside the localized Help submenu.
- Announcements: removed the old initial-post action. The Announcements screen seeds four Groq-first AI-reviewed drafts (Intro, v1.1–1.8 changelog, v2/v2.1 intro, v2.3 changelog), falls back to Cloudflare AI or editable source templates, keeps the latest 10, and supports preview, edit, publish and updating an existing channel post. Posts use Telegram HTML rather than visible Markdown asterisks.
- Broadcast: the admin now chooses between all private users or one/multiple registered groups. All configured admin IDs are excluded from everyone-broadcast counts and delivery. Group broadcasts are sent by the bot API and allow Persian/Arabic text.
- Deploy notices: added Cloudflare `[version_metadata]` binding `CF_VERSION_METADATA`. The one-minute scheduler detects each new Worker version and sends each saved user a localized message asking them to send `/start`. The same version is never notified twice.
- Delivery safety: deployment notices, private broadcasts and group broadcasts share one queue; only one bounded batch is processed per minute to avoid stacking multiple outbound batches in one cron invocation.
- Backup now includes `announcement_drafts`, `group_broadcasts` and `deployment_notices`; transient announcement/group-broadcast input states are excluded.

## v2.3 verification

- Regression tests cover Telegram HTML formatting, Groq-first announcement generation, draft retention and persistence, admin-excluded everyone broadcasts, multi-group Persian broadcasts, and per-version localized deployment notices.
- Tests use mocked provider/Telegram responses and a SQLite adapter. They validate application logic, not live API keys, Telegram permissions, Cloudflare account limits or production deployment.


## v2.4 — Report workflow and learning improvements

- Revised reports now include a translation in the user's selected language (fa/en/de); if the main revision response omits it, the bot tries the translation provider cascade as a fallback. Confirmation remains blocked until a translation is available, with a manual retry button.
- The revised German text is sent in a Telegram `<pre>` block for native copy interaction. The Revise action now uses the latest revision as its input, so users only need to type new instructions.
- Character counts (source and revised) and the configured minimum appear before confirmation. The Confirm button is not offered while the revised text is below the minimum.
- Published group reports include the author's clickable Telegram display name and ID.
- A single daily 7-day status report is pinned per group at 00:00 Tehran, then edited in place after report submissions, admin excuses, joins/leaves and invalidations. It is unpinned/deleted and replaced at the next Tehran midnight. The bot needs `can_pin_messages` to pin; without it, the message still sends and updates but remains unpinned.
- After a report posts, the user receives one grouped list of AI-suggested words found in that report. They can reply with item numbers or exact custom phrases present in the report, maximum five. Persian and Arabic numerals/separators are normalized.
- Each user's selected words are translated in one AI batch and saved as one pending report-word batch. Admins receive one notification per report, can inspect the complete list in one message, and approve/reject the batch. Approved words are inserted into the quiz dictionary.
- Every successful AI Support question/answer is logged with user name, ID, language, provider and timestamp. Admins can download up to the latest 10,000 records as UTF-8 CSV (reduced automatically if the file would exceed Telegram’s upload limit) from Admin panel → FAQ/AI Logs. AI Support tells users that conversations are logged for admin review/support improvement.
- Added additive D1 migrations for `report_drafts.translation`, `members.first_name`, `report_word_batches` and `ai_support_logs`; backup includes the two new tables.

- `/flag` and `/invalidate` now resolve the replied-to bot message through the stored `reports.message_id`, so report ownership/flags refer to the actual author rather than the bot account. Admin notices include clickable author and flagger names.

## v2.4 verification

- 36/36 regression tests passed using Node 22, mocked AI/Telegram responses, and a SQLite adapter.
- Tests cover translation return, batch vocabulary translation, grouped word submissions, AI Support logs, member display names, pinned/editable daily status, and report workflow source guards.
- The tests do not verify live provider credentials, actual Telegram pin permissions, real-user copy UI behavior on every Telegram client, or a live Cloudflare deployment. External dependencies were represented by temporary test stubs in this local test run; these stubs are excluded from the release archive and the project's normal `npm ci` installs the real packages.



## v2.4.1 UI changes

- Main menu: after a level is selected, the Write report action appears first on its own full-width inline-keyboard row. The main menu no longer contains separate Today's theme, Reminder, Language, Contact admin, or Rules buttons.
- Settings: Reminder on/off and Language are grouped under Settings. Changing the language returns the user to Settings.
- Help: FAQ, AI Support, Help guide, Rules and Contact admin remain grouped under Help.
- Report start: the current group's today's theme and writing prompt are displayed in the same screen as the report-writing instructions. The separate theme menu entry is no longer shown.
- Mandatory channel join: the prompt and the “not joined” error now include both English and Persian on the same message for every user language.
- This is an additive UI-only update; it does not change the report, vocabulary, daily status, broadcast, or AI support database tables.


## v2.5.0 UI bug fixes

- **Change level** is now also available in Settings; the existing main-menu shortcut is retained. The level picker and validation screens opened from Settings return to Settings.
- The main menu checks actual group membership through `getUserGroups()` and queue membership through `getQueueRow()`.
- Group members do not see **Queue position**.
- Queued users do not see **Write report**, **My streak**, or **Leaderboard**; they retain **Queue position** so they can check or leave the queue.
- Report writing and group statistics are shown only to users who are actual group members and are not waiting in the queue.
- Users without a group or queue retain **Choose level** and **Queue position**.
- No database schema changes are required.


## v2.5.1 — dictionary checklist and clean chat

- Dictionary suggestions now use callback buttons for each of up to five AI suggestions. Select all toggles to Deselect all. Write your own allows one or more custom German entries, validated against the published report. The combined total is capped at five.
- Selection changes edit one prompt message; users no longer type `all` or item numbers. Submissions still reach the admins as one grouped report-word batch.
- Telegram `pinned_message` service notifications are deleted only when they refer to the bot's own daily status message; other members' and admins' pin notifications remain. The actual daily status message stays pinned and is edited/replaced as before. The bot must retain its group admin `Delete messages` permission.
- Temporary bot messages are tracked in the new additive D1 `message_cleanup` table. They are deleted after roughly 30 seconds, and all tracked temporary messages in that chat are removed when a new action begins. A one-minute cron handles timer fallbacks if the Worker timer does not complete.
- Slash-command messages are deleted before their handlers respond. Report draft input is intentionally preserved as the original for comparison. Revision instructions and custom dictionary input are removed after processing.
- AI loading/typing messages are deleted as soon as the result is ready. The post-publication review/feedback/character-count summary is removed; the original report, revised text, translation and group-published report remain.
- Daily reminders are stored by message ID and removed at 00:00 Tehran. Deployment notices are stored by message ID and removed when the user presses `/start`.
- The last backup file and its confirmation are deleted only after a replacement backup has been sent successfully.
- Main private/admin screens now replace stale panels; temporary confirmation and broadcast-completion notices are removed after their short lifetime or on the next action.
- No existing tables or columns are dropped. `message_cleanup` is created automatically by the existing startup migration.

### v2.5.1 verification
- Regression tests: 56/56 passed.
- JavaScript syntax checks: 15/15 passed.
- Module import smoke test: passed.
- ZIP excludes `.dev.vars`, `.env*`, `node_modules`, `.wrangler` and `.git`.
- Live Cloudflare deployment, Telegram deletion permissions and real Telegram UI behavior still require verification on the production bot.


## v2.6 — deployment release workflow and chatbot logs

- `src/release.js` is the release metadata source of truth. `APP_VERSION` must match `package.json`; `RELEASE_NOTES` contains the Persian changelog used for the next deployment draft.
- On each new Cloudflare Worker Version Metadata ID, the minute scheduler creates one editable release draft (`release-<worker-version-id>`) and sends each configured admin one private reminder with a direct **Review release draft** button.
- The release draft is not published automatically. Admin reviews/edits it and explicitly presses **Post**. The reminder is idempotent per admin and Worker version.
- The announcement preview shows the same version footer that will be posted. Every channel post/update is stamped with `📦 نسخه ربات: vX.Y`.
- Release-generated drafts are sorted above legacy announcement drafts so the newest release draft is immediately visible.
- User deployment notices now include the semantic app version and still ask users to send `/start` to refresh their private menu.
- The existing `ai_support_logs` table gains an additive `feature` column. Existing rows migrate as `ai_support`; new records include AI Support Q&A, initial/follow-up report revisions, `/dictionary` translations, manual report translation retries and selected report vocabulary translations.
- Admin panel → FAQ/AI Logs → **Download Chatbot Logs (CSV)** exports feature, timestamp, user name/ID, username, language, provider, user message and bot response.
- Report-writing screens disclose that report drafts, AI revisions and translations may be stored for admin review and service quality. AI Support already discloses Q&A logging.
- The logging/export is limited to AI interactions. It does not record ordinary menu clicks, group conversation messages, or human-admin replies.
- D1 migration is additive: `ALTER TABLE ai_support_logs ADD COLUMN feature TEXT NOT NULL DEFAULT 'ai_support'`. No database reset is required.


### v2.6 release identity correction
- Public app version is `2.6` (npm package version `2.6.0`).
- The deployment admin reminder, release draft heading, AI announcement prompt and announcement fallback templates use the official name **Strenger Lehrer**.
- Removed the incorrect Persian name from current bot identity and announcement source strings.
- Every channel announcement continues to receive the `v2.6` version footer.


### v2.6 admin panel, AI output and public-content boundary
- Reorganized the admin landing page into the requested four primary actions in two rows, followed by a combined Groups & Backup screen and a Settings screen.
- Moved limits, queue refresh, editing, rules, FAQ/AI logs, provider diagnostics, dictionary, vocabulary and group operations into Settings; removed duplicate Rules/FAQ placeholders from the text editor.
- Merged Summary and Groups into one overview screen with backup.
- Direct Contact Admin now appears only in Help. AI Support works for admin accounts without learner onboarding and exits cleanly when returning to Help.
- Removed the AI Support "Thinking..." chat message. AI-generated report, translation, vocabulary, theme, support and announcement output is normalized to Telegram HTML with Markdown asterisks removed.
- Added deterministic filtering/refusal for admin-only support questions. Groq/Cloudflare receive only public FAQ, channel and chat-history context; the FAQ screen also hides admin-only entries and channel posts.
- Public release notes and announcement-generation prompts now exclude admin-only changes, internal tools, backups, logs, exports and provider details.
- Personal group invitation messages are replaced on re-invite and deleted after successful joining; the private menu is reopened. The announcements-channel onboarding link panel is deleted on membership confirmation.
- All existing D1 tables remain in place; invite-message tracking uses the existing bot state store and requires no migration.


## v2.6 historical Persian announcement recovery
- Added two editable, unpublished Persian v2.1 drafts based on the user's screenshot.
- Draft 1 covers direct AI-assisted report writing, preview/edit/confirm before group submission, error explanations, vocabulary suggestions, four-option vocabulary quizzes and the daily-theme bonus.
- Draft 2 covers moving FAQ and AI Support into Help and localized deployment notices with `/start` refresh instructions.
- Admin-only details from the screenshot (broadcasting, draft management, internal approval, provider chain, data management) are not included in public channel drafts.
- A one-time D1 state marker prevents old historical drafts from being recreated after they age out of the latest-ten window.
- Announcement previews and channel posts now use the historical draft's version in the footer.
- No D1 schema migration is required.


## v2.7 — New announcement composer and group translation

- Added a one-message custom announcement composer in Admin → Announcements. It saves the admin's text as a draft, converts supported Markdown/Telegram HTML to Telegram HTML, previews it, and publishes only after the admin presses Post.
- Added a two-step `Delete from bot only` action. It removes the announcement draft row, refuses deletion while publishing, and never calls Telegram delete/edit APIs for the channel post.
- New manual announcement drafts are kept in the same newest-first, maximum-10 draft list; the existing oldest-draft retention remains in effect.
- Added group `/translate` for both reply-to-message and `/translate <word or phrase>` usage. Target language follows the user's selected bot language (with Telegram language fallback).
- Added a one-tap `📚 /dictionary` inline button for terms up to 120 characters. It submits a full dictionary suggestion through the existing admin-approval flow and removes the button after successful submission.
- Added group translation question/answer records to the existing downloadable chatbot log, including cached translations.
- Historical deployment drafts preserve their original version footer when previewed or republished under a newer app version.


## v2.8.0 changes

- Prevent Telegram channel membership updates from entering the learning-group roster. Scheduled daily reports now iterate only `level_groups` and verify `getChat().type` is `group` or `supergroup` before posting. Legacy announcement-channel group/member rows and the stale bot-generated status message are removed; historical report/excuse data is preserved. Exclusive-group reports remain scoped to their own roster and history.
- FAQ contains ten localized beginner questions answered by AI Support, with AI Support first and Ask your question last. Both FAQ and free-form AI exchanges store the exact user question and displayed answer in `ai_support_logs`. If that durable audit write fails, the answer is withheld and admins are notified.
- Added mandatory Persian/English translation preference for German UI users. The separate preference is stored in D1, survives UI-language changes and is used for report and group translation.
- Added permanent per-group `/kick` and `/unban` moderation with active-invite revocation, queue removal, join protection and backup coverage. Queue filling continues to the next same-level group if all queued users are banned from the current destination.
- Announcement navigation has three actions; the drafts view shows five latest drafts without deleting older saved drafts.
- Added durable `analytics_events`; included it and `group_bans` in SQL backups. Dictionary suggestions and AI audit logs remain in their existing persistent D1 tables.
- Clarified rules, renamed Help guide to Command guide, and hide admin commands from ordinary users.

## v2.8.0 verification

- Regression tests: 93/93 passed using the local SQLite/D1-compatible test adapter and mocked Telegram/AI APIs.
- JavaScript syntax checks: 16/16 passed.
- Module import smoke test: 14/14 passed with temporary test-only `grammy`/`luxon` stubs.
- A clean `npm ci` attempt timed out in this environment; the temporary stubs were restored and are excluded from the release ZIP. Run `npm ci` and `npm test` with Node.js 22.13 or newer on the deployment machine before deploying.
- Live Cloudflare deployment, production D1 usage, real Telegram permissions, and live AI credentials were not tested.

The regression suite covers the channel-report incident and stale-post cleanup/retry, exclusive-group streak preservation, manual per-group bans, German translation preference, FAQ Q&A persistence, five-draft navigation, and additive schema/backups.

Before production deploy: verify Cloudflare D1 binding points to the existing production database, take a fresh SQL backup, confirm the bot is admin in every registered study group with required permissions, and verify `ANNOUNCE_CHANNEL_ID` (or the configured announcements channel username). No external database migration is performed by this release.
