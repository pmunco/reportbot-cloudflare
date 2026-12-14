# Operations · ReportBot 3.1

The commands below are for a later authorized rollout. Keep your production configuration and previous working version. The local updater does not run these commands.

## Configure a separate test environment

Use a separate test bot, Worker, D1 database, groups and announcements channel. Do not connect a test Worker to production data, even temporarily. Scheduled jobs process memberships, reminders, broadcasts and release notices. Do not point the live bot at a test URL.

1. In a separate copy of the folder, replace the bundled live Worker name with a new staging Worker name. Set `database_name` and `database_id` in `wrangler.toml` to the staging D1 details. Keep `binding = "DB"`, the schedules, compatibility flags and version metadata. Use the existing `AI` binding only on an appropriate Cloudflare account.
2. Set the Worker variables and secrets below in the correct Cloudflare environment. A local `.dev.vars` does not update the deployed Worker. This package deliberately leaves yours out. Use `.dev.vars.example` only as a reference for local testing.
3. The upgrade launcher requires an existing Worker. Only in the separate staging copy with a new name and test D1 ID, run `npx wrangler deploy --keep-vars` to create the test Worker. If the Worker does not exist yet, use an empty D1 database and set the variables in Cloudflare before connecting the test webhook. Register only the test bot. Set channel and group rights below.
4. Run the staging checklist before selecting the live Worker. Use invented accounts and messages in local or staging fixtures.

### Security and settings

| Setting | Required action |
| --- | --- |
| `BOT_TOKEN` | Cloudflare secret for the intended Telegram bot. Keep the existing live token private. |
| `ADMIN_ID` | Check that your numeric ID `1922115674` is included. This is the source of bot-wide privileges. A comma-separated list preserves additional authorized administrators. Do not add a username. |
| `WEBHOOK_SECRET` | Mandatory in v3. The Windows launcher can supply it for an unsigned v2.9 bot. For manual setup, use a private random Telegram webhook token, 1–256 characters drawn from A–Z, a–z, 0–9, underscore or hyphen. The Worker and Telegram must have exactly the same value. |
| `ANNOUNCE_CHANNEL_ID` and `ANNOUNCE_CHANNEL_USERNAME` | Set both for a test channel before using staging. The original fallback is `@strengerlehrerchannel`. The ID or channel handle is used for membership and delivery, the username for the join URL. |
| `GROQ_API_KEY` and `GROQ_FREE_PLAN_CONFIRMED=true` | Enable this route only after verifying that the account is on Groq Free. Uses `openai/gpt-oss-20b` for routine calls and `openai/gpt-oss-120b` for harder work. |
| `AI` and `CLOUDFLARE_WORKERS_FREE_PLAN_CONFIRMED=true` | Optional Workers AI binding with confirmed Workers Free plan. The allowed model is `@cf/meta/llama-3.3-70b-instruct-fp8-fast`. |
| `OPENROUTER_API_KEY`, `OPENROUTER_ZDR_ONLY_CONFIRMED=true` and `OPENROUTER_DATA_COLLECTION_DENIED=true` | Optional. Enable only if account settings enforce zero data retention and deny data collection. Only the free router or an explicit `:free` route is accepted. |
| `GEMINI_API_KEY`, `GEMINI_FREE_TIER_NO_BILLING_CONFIRMED=true` and `GEMINI_SERVICE_ELIGIBILITY_CONFIRMED=true` | Optional Gemini review. Read the conditions below first. |
| `TEST_USER_IDS` | Optional comma-separated numeric test IDs. Empty disables the private reset command. |

Configure **at least one eligible AI route** before using translation, AI report revision, new reading questions or semantic grading. Existing API keys alone may leave v3 AI disabled. The flags describe the account you have verified. They do not change billing plans. Run `/aitest` in your private admin chat to inspect configuration, then test real responses on staging.

## Optional AI providers

Use Cloudflare Dashboard → Workers & Pages → reportbot → Settings → Variables and Secrets. Keys belong in secrets. Set flags only after verifying the corresponding account. The Windows launcher can supply missing flags at upload if a key already exists. Skip a prompt with Enter. Explicit false values are preserved. Remove a stale model override if `/aitest` reports it. Do not copy production keys to the test bot.

- The standard order is Groq, Cloudflare Workers AI, OpenRouter. `AI_PROVIDER_ORDER` and `AI_FAQ_PROVIDER_ORDER` prioritize routes. All remaining eligible routes are appended. **To exclude a provider, disable its flag or remove its key**. Configure two or more standard providers for redundancy. Failures use the next eligible service within a shared time budget. If all fail, AI-dependent tasks stop, and suggestions can still be submitted unchanged.
- Verify OpenRouter [privacy](https://openrouter.ai/settings/privacy) across all model groups and the key's workspace. Require zero data retention, deny data collection, disable training and prompt publication. Confirm with `OPENROUTER` when offered. Each request also requires ZDR and zero prompt, completion and request prices. If no endpoint qualifies, the request can fail. The free router does not guarantee a particular model.
- Confirm `GEMINI` only with a non-billed Free project, eligible professional or business use and a service restricted to eligible adults and supported locations. Read [Google's terms](https://ai.google.dev/gemini-api/terms), [available regions](https://ai.google.dev/gemini-api/docs/available-regions) and [pricing](https://ai.google.dev/gemini-api/docs/pricing). Leave it off if minors are likely to use the service or the audience is unrestricted. Iran is unsupported. The EEA, UK and Switzerland require paid access. This bot does not verify age, residence or billing. Language is never used to infer geography.
- Gemini uses `gemini-3.5-flash-lite` only for the first revision of a fictional, non-personal draft. The explicit choice is bound to the user and expires ten minutes after the prompt. Cancel or send `/report` again to discard it. It is consumed once, even on failure. Google may train on input and output and allow human review. Text checks for obvious identifiers cannot detect all private material. No Telegram profile, support history or private instructions are added to this request. Standard routes handle follow-ups and take over on failure.
- Review [Groq limits](https://console.groq.com/docs/rate-limits) periodically. The bot uses shared Groq counters and the estimates in `docs/FIXES.md`. `/aitest` reports local reservations only. A 429 can still occur if upstream limits or reset periods differ. NVIDIA’s direct hosted trial, Token Harbor, Dahl and TokenRouter remain disabled.

## Test account reset

For isolated onboarding checks, prefer a separate test bot and D1. For a known test account, obtain its number with `/id`. Add it to `TEST_USER_IDS` as a text variable. No ID is included by default. Leave groups from that account first, allow pending actions to finish, then use `/clearuserhistory ID` privately as an admin. Review the ID before confirming. Admin accounts cannot be targets. Cancelling, replacing the request, or waiting two minutes invalidates the button.

One D1 transaction clears the selected account's profile, consent, queue, group records, invites, D1 bans, report history, quizzes, dictionary suggestions, support, feedback, analytics, points and associated session state. Quizzes created from deleted reports close. Anonymous placeholders preserve other learners' answers and scores. Shared quota counters, aggregate statistics and shared caches remain. The reset does not delete messages or leave groups in Telegram, undo Telegram bans, revoke external links, rewrite backups, or remove information from third-party systems. Send `/start` from the test account to repeat onboarding. For consent withdrawal reinstatement use `/restore` instead.


### Telegram setup and webhook transition

Keep a working webhook with its existing URL and matching secret. Automatic setup supports standard `https://reportbot.<your-subdomain>.workers.dev` URLs, including existing paths and query strings. The launcher preserves explicitly listed Telegram event types and ensures the three required ones are included when the list is nonempty. If no list is reported, Telegram retains its existing default selection. Check `chat_member` delivery on staging.

**Manual setup only** applies to custom endpoints, custom certificates, pinned IPs or operators who prefer to manage the secret themselves. Preserve any custom endpoint settings in addition to the example below. If v2.9 currently lacks a secret, configure Telegram's `setWebhook` with the current live HTTPS URL and a new private `secret_token` while v2.9 still accepts it, then set the matching `WEBHOOK_SECRET` on that Worker. Confirm v2.9 still responds before replacing the code. Never use `drop_pending_updates=true`. Keep any additional update types from your existing setup.

The minimum payload for `setWebhook` is shown below. Substitute the placeholders in private. Skip this step if using automatic setup.

```json
{
  "url": "https://YOUR-WORKER-URL",
  "secret_token": "YOUR_PRIVATE_WEBHOOK_SECRET",
  "allowed_updates": ["message", "callback_query", "chat_member"],
  "drop_pending_updates": false
}
```

The secret belongs in Telegram's `secret_token` setting and in the Worker's secret store. A missing or invalid Worker secret returns HTTP 503. A mismatch returns HTTP 401. A GET health response alone does not test the webhook. Verify delivery through a real command and Telegram's `getWebhookInfo`. Do not paste tokenized URLs into support chats.

The bot needs Telegram administrator rights for member checks and to receive `chat_member` updates. Grant group invite, restrict/ban, delete and pin permissions appropriate to the existing functions. Allow access to the announcements channel for membership checks and posting if you use channel publishing. The private Menu sync runs on the minute schedule. On standard workers.dev hosts it uses /_reportbot/menu. Keep that route on the same Worker and leave the existing webhook path unchanged. A client may require reopening the chat or pressing Start on a deep link.

## Staging checklist

- [ ] Sign in as a learner and as the configured admin. Check Menu → main screen → Admin panel, `/panel`, `/faq` → AI Support, `/aitest`, and all three UI languages. Verify ordinary learners cannot open the panel.
- [ ] Post a report in a test group. Follow the quiz link on a phone. Confirm the full report, the three questions, typed answers, score and closing time. Try a paraphrase, a typo, an incorrect number and a negation.
- [ ] Reply with `/translate` and try `/translate Anschließend`. Check the source, Persian and English. Edit a personal and a member's dictionary suggestion, including a report batch.
- [ ] Check Suggestions with AI, without AI and during an outage. Submit the original, ask for more information as admin and review the reply. Verify the paused Points button and `/points`. Check that the admin can file an issue, approve a recommendation with a priority and open the private roadmap.
- [ ] Verify a queue, a level transfer, locking, unlocking, private topic selection and the next Tehran midnight. Existing members must retain access when admissions are locked.
- [ ] Inspect Worker logs, D1 usage and AI account limits during a representative set of reports. Check Telegram delivery, permissions and command scopes. Existing BotFather language-specific or chat-specific overrides may take precedence over general command lists.
- [ ] Verify backup restoration on an isolated database and delivery notices using only test accounts.

## Upgrade the live bot when ready

For v3.0 upgrades, keep the same Telegram bot token, WEBHOOK_SECRET and Worker settings. If your running bot is still v2.9 and unsigned, only the hidden local prompt in `deploy.cmd` needs the current BotFather token. Verify the bot username and webhook hostname before typing `DEPLOY`. Confirm only genuinely free plans if prompted. The launcher exports D1 beside the project under `ReportBot-private-backups` before upload. If Telegram accepts the secret but upload fails, inspect Cloudflare history before retrying. The launcher keeps existing variables with `--keep-vars`.


1. Keep the previous working Worker version, route, webhook setup, dashboard settings and original v2.9 folder available for rollback. Note the existing database name and ID in Cloudflare. Do not use any test IDs or assume the uploaded configuration is current.
2. The launcher exports D1 before uploading. To create a separate backup beforehand, export the complete production D1 database to a protected location outside this folder. From your verified v2.9 configuration, run `npx wrangler d1 export YOUR_DATABASE_NAME --remote --output=../before-v3.sql`. Verify the export. The private `/backup` file is a supplementary business-data export. It omits operational state, invitation links and webhook receipts.
3. Use the **verified live** `wrangler.toml` from v2.9 in a separate v3 release folder, preserving the existing Worker name, route, D1 ID, `DB` binding and schedules. Confirm the Cloudflare account with `npx wrangler whoami`. Check `ADMIN_ID`, webhook secret and AI flags on that exact Worker. Avoid changing the working Telegram endpoint.
4. Run `npm ci` and `npm run check` in the release folder. When ready for a real production release, use `npm run deploy` or the Windows `deploy.cmd`. Deployment uses `--keep-vars`. **Each new application version with Worker version metadata can automatically send private update notices to members.** The channel announcement is a separate draft for manual approval. Do not repeatedly deploy for testing.
5. The first authenticated update or scheduled run applies additive migrations. **Do not run `database/schema.sql` against the existing database, reset tables, create a replacement production database or import the sample fixture.** No manual re-enrollment is required for previously consented members. Check the member list, queues, current reports, `/panel`, `/aitest`, a real translation and the Telegram webhook status.
6. In private, send `/d_themes` and pause each of your three unused groups. The group IDs were not supplied, so none were automatically disabled. To keep them empty, also use `/lockgroup` in each or the private Group admission picker. Check each label after tapping. `/e_themes` and `/unlockgroup` reverse the respective settings.

## Rollback

If critical checks fail, restore the previous working code version on the same Worker through Cloudflare's deployment history. Preserve the existing D1 binding and Telegram webhook secret. Keep the additive v3 tables in place. Restoring an old SQL export over production would discard activity after that backup. Review pending jobs, memberships and invitations, including any interrupted transfers, before resuming automation. A code rollback cannot retract messages or undo Telegram actions.

If rolling back to v2.9, admission locks and topic pauses are unavailable there. Telegram command lists also persist independently of Worker versions. Restore earlier bot command scopes if rolling back. Before returning to v3 after manually changing the scopes, clear only the `telegram_menu_v3` marker in `bot_state` for `chat_id=0` on the intended database if menu synchronization is needed.
