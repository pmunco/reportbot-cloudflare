# ReportBot v2.5.0 — AI repair and deployment notes

## Upgrade your existing Cloudflare deployment

1. Back up the current D1 database (for example via the existing admin `/backup` command, or Cloudflare D1 export). Keep your existing Worker name, D1 database ID and webhook URL. The ZIP preserves the uploaded configuration; do not create another database or run destructive restore commands.
2. Extract into a clean folder and open a terminal there. Use Node.js 22.13 or newer (the regression tests use built-in SQLite).

   ```sh
   npm ci
   npm test
   npx wrangler whoami
   npm run deploy
   ```

3. Existing Cloudflare secrets are not bundled. If they are already set on this Worker, keep them. If required, set `BOT_TOKEN`, `ADMIN_ID`, and `WEBHOOK_SECRET` using `npx wrangler secret put NAME`. Keep the Telegram webhook's secret token consistent with the Worker. Cloudflare Workers AI is now bound in `wrangler.toml`; a separate AI key is not needed for this provider, but inference depends on your Cloudflare account's access and limits.
4. Optionally add an external provider, e.g. `npx wrangler secret put GROQ_API_KEY`. Other existing provider keys are supported: `ANTHROPIC_API_KEY`, `NVIDIA_API_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `DAHL_API_KEY`, `TOKENROUTER_API_KEY`, `TOKENHARBOR_API_KEY`. Model overrides are `ANTHROPIC_MODEL`, `NVIDIA_MODEL`, `GEMINI_MODEL`, etc.; the native override is `CLOUDFLARE_MODEL`. These overrides take precedence over the new defaults. Known retired v2 overrides for NVIDIA and OpenRouter are automatically migrated in this version. Other overrides remain respected. In Cloudflare Workers → Settings → Variables and Secrets, use `NVIDIA_MODEL=nvidia/nemotron-3.5-lightning-30b-a3b`, `OPENROUTER_MODEL=openrouter/free`, `GEMINI_MODEL=gemini-3.5-flash-lite`, and `CLOUDFLARE_MODEL=@cf/meta/llama-3.3-70b-instruct-fp8-fast` if you want to set them explicitly.
5. Send `/aitest` to the bot in private from an authorized admin account, or select **Admin panel → AI connection test**. This sends a harmless JSON prompt to each configured provider. Verified providers are listed first with ✅; all failed and unconfigured providers appear at the bottom with ❌. Check both JSON and text workflows manually after deployment.
6. If old `AI_PROVIDER_ORDER` or `AI_FAQ_PROVIDER_ORDER` variables are set, those explicit lists still take precedence over the new defaults. The default report/translation order now starts with the verified Groq connection, then Cloudflare, followed by the optional providers. If you have an explicit old order configured, update it to `groq,cloudflare,anthropic,nvidia,gemini,openrouter` or remove the override. Only list providers you trust to process learner data. Unconfigured providers are skipped.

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

Local Node 22 tests: 40/40 pass. All 14 source, script and test modules pass `node --check`. Tests use mocked AI/Telegram responses and a SQLite adapter; the delivery-queue unit tests use temporary import stubs for external modules that are not invoked by those tests. Live API credentials, Telegram permissions, a full dependency installation and a real Wrangler deployment were not verified in this environment. The uploaded `.dev.vars`, local `.wrangler` data, `node_modules` and `.git` history are deliberately excluded; existing remote secrets and production D1 data are not changed by this archive.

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
