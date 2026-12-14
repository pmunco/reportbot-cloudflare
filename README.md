# ReportBot 3.1 · Strenger Lehrer

A Telegram bot for German writing groups on Cloudflare Workers and D1. This is a local release candidate. Opening the updater or the roadmap does not deploy it.

[Roadmap PDF](docs/ROADMAP.pdf) · [Roadmap Markdown](docs/ROADMAP.md) · [Command inventory](docs/COMMANDS.md) · [Feature notes](docs/FIXES.md) · [Test record](docs/TEST-RESULTS.txt) · [Operations](docs/OPERATIONS.md)

## Update a Windows v3.0 or earlier v3.1 offline project

1. Extract the small update ZIP **beside** your existing `reportbot-cloudflare` folder. Keep the existing `vendor` directory. Node.js 24 LTS works, including 24.18.0.
2. Open `Apply-v3.1.cmd` in the extracted updater. Check the displayed project path and planned moves. If prompted for a folder, drag the existing project folder into the terminal and press Enter. Type `UPDATE` to apply the local changes. Enter alone cancels.
3. The updater checks package hashes and stops on conflicting source edits. It moves replaced files, obsolete root documents, the old roadmap, the original project ZIP and recognized generated `dist` files into a dated sibling folder under `ReportBot-local-backups`. Keep it private. This is a local file backup. It contains no export of production D1. The old project ZIP may itself contain sensitive files.
4. The updater leaves `.git`, `.dev.vars`, `.wrangler`, `wrangler.toml`, `node_modules` and `vendor` in place. It makes no Telegram or Cloudflare requests. If a custom file conflicts, compare the matching file under the updater’s `files` folder and merge the change before retrying.
5. In your existing project folder, run `npm run check`. The dry run regenerates `dist`. A separate clean offline ZIP is available for machines without the v3 dependency archives. Extract it into an empty folder.

## Release notes for v3.1

- **Rules and translation.** English and Persian users receive only their own [English](assets/Strenger-Lehrer-Rules-EN.pdf) or [Persian](assets/Strenger-Lehrer-Rules-FA.pdf) file. German keeps the interface in German and asks for a secondary language first. This also controls report translations and vocabulary. The shared group command `/translate` still displays the original plus both translations.
- **Test accounts.** Add only your own non-admin Telegram test IDs to `TEST_USER_IDS` in the Worker's Variables and Secrets. Use commas for several IDs. Stop activity and leave Telegram groups from the test account. In your private admin chat send `/clearuserhistory ID`, check the name and ID, then press Erase within two minutes. Send `/start` from the test account. Existing Telegram messages, membership, externally retained data and old backups are unaffected. See [reset scope](docs/OPERATIONS.md#test-account-reset).
- **AI.** Report revision, comprehension, Persian vocabulary and bilingual translation use GPT-OSS 120B on Groq. Routine support uses 20B. Other configured free providers take over on invalid answers, timeouts and quota failures. Short requests reserve fewer tokens. Optional Gemini review needs a separate choice for each eligible fictional draft. The new rules explain training and human review. Existing users keep their current group access.
- **Configuration.** Keep the live keys in Cloudflare. The upgrade launcher offers `OPENROUTER` and `GEMINI` only for detected keys with missing confirmation flags. Enter skips an optional route. Review [eligibility](docs/OPERATIONS.md#optional-ai-providers) first. Key presence does not establish eligibility. The launcher still requires `DEPLOY` before backup and upload.

- **Private Menu** opens the same conversation as `/start` through a small Telegram Web App on a standard Workers URL. The launcher checks Telegram’s signature and timestamp, runs the normal private onboarding and access checks, then closes. Telegram may show a first-use permission dialog. If the launcher is unavailable, type `/start`. For custom webhook domains the menu offers just `/start`. The group command list remains available.
- **Points** stays on the main menu with a pause symbol. Tapping it or typing `/points` reports the pause. The ledger continues recording credits. Streaks and the leaderboard are unchanged.
- **Group broadcasts** begin after confirmation, with up to six groups in the first attempt. A D1 lease prevents simultaneous delivery batches. The minute job continues queued work in batches of up to 18, sharing turns with private work. Each group advances the cursor separately. A slow connection, a busy lease or a Telegram retry delay can postpone delivery. The sender cannot guarantee exactly-once delivery if the network fails just after Telegram accepts a message.
- **Release drafts** use one notice per application version. Posting marks the reminder as handled. Opening, posting, deleting or redeploying that version should not recreate it. The bot still sends a new release notice to members on a new app version. Review the editable channel draft before posting.
- **Admin feedback** now has two paths in `/panel`. Choose **My suggestions** for personal bugs, recommendations and history. Choose **Review suggestions** for the shared inbox. Bugs go first. Approve a bug directly. For a recommendation choose **Approve**, then **High**, **Medium** or **Low** to finalize. AI can suggest a rank during the existing revision request. The admin makes the decision. Earlier accepted ideas without a rank can be ranked without a second approval message.
- **Roadmap** in the private admin panel generates an HTML attachment combining the feature plan with approved submissions. Open it locally and print to PDF if desired. Approved bugs come before priority-ranked recommendations. Each attachment includes up to 100 submissions. Follow the next-page button for more. Only the first includes the fixed feature plan. Submitted text may contain personal details. Keep exports private and out of Git. The repository PDF and Markdown are curated snapshots, never automatically overwritten by member feedback.

## Checks and operating limits

Run these commands from the project root for a clean Windows verification. The first command rebuilds `node_modules` using the bundled archives. Other operating systems need their own npm platform packages and may need to omit `--offline`.

```sh
npm ci --offline --include=dev --include=optional --ignore-scripts --bin-links=true --no-audit --no-fund
node scripts/windows-tools.mjs
npm run check
```

`npm run check` runs tests, bundles with `--dry-run` and checks the Worker using local D1 and simulated Telegram and AI responses. The tests deliberately simulate outages. `check.cmd` also reads the real Worker configuration. `deploy.cmd` and `npm run deploy` are live upgrade tools. Do not use them for local verification.

`/aitest` shows routing and remaining estimates for the bot's UTC daily budgets. It reads local D1 counters without calling providers. Configure at least two standard routes for automatic failover. Provider availability, actual balances and billing status must be checked separately. `npm test` prints a dot per passing test. Use `npm run test:verbose` to inspect simulated failure logs.

## Project layout

| Location | Purpose |
| --- | --- |
| `src/` | Worker logic, Telegram handlers, D1 access, translations and generated schema |
| `database/schema.sql` | Canonical SQL for a fresh database and the migration generator |
| `docs/` | Feature plan, PDF, command audit, change notes, verification and operating instructions |
| `scripts/` | Offline checks, generators and guarded deployment utilities |
| `tests/` | Automated checks and synthetic migration fixtures for v2.9 and v3.0 |
| `assets/` | Single-language rules PDFs and shared HTML source |
| `vendor/` | Verified npm archives and licenses for offline Windows installation |
| Root | Launchers, npm manifests, Git exclusions, Cloudflare configuration and local secret template |

`node_modules` and `dist` are generated. `.wrangler` may contain local data. Keep all three out of commits. Never commit `.dev.vars`, exports, private feedback, archive ZIPs, bot tokens or SQL backups. Retain the v3.0 D1 binding and existing secrets. Never run the whole schema against a populated database.

## Copilot and release checklist

1. Change the relevant handler and add a regression test. Keep new schema changes additive. Run `node scripts/gen-schema.mjs` after changing `database/schema.sql`. v3.1 adds two nullable feedback priority fields and a retry timestamp on group jobs.
2. The public release label is `v3.1` and its npm version is `3.1.0`. Update `src/release.js`, `package.json`, both project version entries in `package-lock.json` and the launcher title together. Keep the Persian channel text limited to learner changes.
3. Update this README and `docs/features.json` for every update. Keep only current and upcoming features. Sort bugs before high, medium and low priorities. Run `python scripts/roadmap.py` with Python 3 and ReportLab to regenerate `docs/ROADMAP.md` and `docs/ROADMAP.pdf`. Inspect both pages. Move completed items to Current and remove duplicates.
4. Run `npm run check`, update `docs/TEST-RESULTS.txt` and record any change in database writes, external calls, AI budget or bundle size. Check `git status --short` and `git diff --stat`. Include the relocated files and generated schema. Keep secrets and personal data out of the diff. Commit locally only when requested. A commit does not require deployment.

## Maintaining rules

Edit `assets/rules-bilingual.html` and run `python scripts/rules.py` with Python, Playwright, Chromium and the Noto Sans and Noto Sans Arabic fonts on Linux. Commit the two PDFs and `src/rules-pdf.js` together. These tools are only needed to regenerate the attachments. Base consent is unchanged. Gemini's v1 addendum has an independent, short-lived, per-draft choice. Version that choice again if its scope changes.
