# Command audit · ReportBot 3.1

**29 distinct command names, 30 grammY registrations.** The only repeated name is `/unban`. The bot selects a single handler according to chat type. Automated checks compare the registered names with the three Telegram menu scopes and the English, German and Persian command guides. Re-run `npm run audit:commands` for the inventory and `npm test` for behavior.

## Private chat

| Command | Purpose |
| --- | --- |
| `/start` | Open the main menu or continue onboarding. The quiz button uses a private `/start quiz_ID` deep link. |
| `/report` | Begin a daily report. In a group the bot sends a private hint. |
| `/suggestions` | Open Bugs and Recommendations and check recent submissions. |
| `/points` | Report the temporary points display pause. Credits remain stored. |
| `/support` | Contact a human admin through the support inbox. |

## Private chat and groups

| Command | Purpose |
| --- | --- |
| `/help` | Open Help in private or display the learner guide in a group. Admin instructions stay private. |
| `/faq` | Frequently asked questions and AI Support. |
| `/rules` | Rules and consent information sent privately. |
| `/dictionary WORD` | Submit a German word or phrase for moderated vocabulary quizzes. A reply can provide the word. |
| `/id` | Show your own Telegram ID. |
| `/ping` | Basic diagnostic. Kept off everyday menus. |

## Group commands

| Command | Purpose |
| --- | --- |
| `/translate` | Reply to text, or send `/translate WORD`, for the original plus Persian and English. |
| `/status` | Refresh the seven-day group status grid. |
| `/flag` | Reply to a report to flag it. Three distinct flags invalidate it. |

## Group administration

The bot checks Telegram group administrator status or the configured bot administrator ID.

| Command | Purpose |
| --- | --- |
| `/addgroup` | Register a learning group and select its level. `/addgroup exclusive` registers a manually managed group. |
| `/removegroup` | Unregister the group. This affects stored group membership. |
| `/invalidate` | Reply to a report to invalidate it. |
| `/kick ID` | Ban a user from this group. A reply also works. |
| `/unban ID` | In a group, lift the local ban. A separate bot-wide ban still applies. |

## Configured bot administrators

| Command | Purpose |
| --- | --- |
| `/panel` | Private admin panel. Also available from the main panel for admins. |
| `/backup` | Private SQL export of persistent business records. |
| `/aitest` | Private routing and estimated local quota check. Makes no inference requests. |
| `/clearuserhistory ID` | Private admin only. Resets one non-admin test profile in `TEST_USER_IDS` after explicit confirmation. |
| `/ban ID` | In private, block bot access and remove the user from learning groups. |
| `/unban ID` | In private, lift a global access ban and its associated bans. Independent manual group bans remain. |
| `/restore ID` | Reinstate access after withdrawal and require new consent. |
| `/d_themes` | Pause daily topics in the current group, or open the private picker. |
| `/e_themes` | Resume daily topics in the current group, or open the private picker. |
| `/lockgroup` | Pause admissions in this group, or manage admission in private. |
| `/unlockgroup` | Resume admissions in this group, or manage admission in private. |

## Cleanup decisions

- `/translate` is the only translation command. V2.9 had no separate `/translation` handler. The old `/translate-e` and `/translate-f` attempts could be parsed as a bilingual request with an unwanted suffix. These and the underscore variants no longer run translation or consume AI quota. Existing usage and cached data are preserved under their retention rules.
- Typed `/d-themes` and `/e-themes` work when Telegram delivers the text. Telegram command names accept underscores, so the registered command names use underscores. Use the underscore form if a client only sends the first part of a hyphenated command.
- The private Menu opens the Start screen. The native fallback offers only `/start` for both admins and learners. All other authorized commands remain available by typing them. The group menu still lists learner actions.
- `/dictionary` submits study vocabulary. `/suggestions` submits product feedback. `/support` contacts a person. FAQ has one entry for free-form AI questions. Older reply buttons remain usable. The legacy vocabulary screen appears only when saved legacy items exist.
- The audit covers the package. It does not inspect your live Telegram account or remove unrelated BotFather overrides.
