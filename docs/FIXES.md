# Feature notes · 3.1

## Release log for v3.1

- The private menu opens the main panel. Points stay paused while balances are retained.
- Group broadcasts start on confirmation. The bot tracks release notifications across redeployments.
- Learners and admins can submit feedback. Admins can prioritize approved recommendations and export the roadmap.
- English and Persian rules arrive as separate files. German users choose the language for their rules and translations before accepting.
- Complex tasks use the larger Groq model. Eligible free providers serve as fallbacks. Gemini review requires a separate choice for each fictional draft.
- `/aitest` shows local quota estimates. `/clearuserhistory ID` resets a designated test profile after confirmation.

## What learners see

- **Translation** shows the original followed by Persian and English. Edited messages have a different cache key. Long results are split, formatting characters are escaped and old counters migrate to a single quota system.
- **Reading** opens a private quiz using a Telegram deep link. Telegram may show Start first. The published report stays above the questions. Each answered question displays the learner’s own text and result before the next question. The bot removes the duplicate user message only after the answer is visible. If grading fails, the answer remains and the quiz does not advance. Reopening an unfinished quiz restores progress after membership and consent checks.
- **Group quiz** has a short German instruction, three questions, a leaderboard and a single Tehran deadline. Answers close at local midnight.
- **Daily topics** use 28 curated prompts per learning track, with four rotating follow-up prompts. A2, B1 and B2/C1 have distinct tracks. Exclusive groups use an offset B1 rotation. Topics repeat after a cycle, not on successive days. No AI budget is needed. A missed send is retried at quarter-hour intervals. Successful deliveries are stored per group and Tehran date.
- **Suggestions** in the main menu opens Bugs and Recommendations. Learners can write without AI, send the original while AI is working, answer up to two clarifying questions, edit the draft or submit the revision. The bot requires a send action. A draft can be sent for 30 minutes while active. Cancelled or stale buttons cannot submit it. Recent submissions and requests for details are under Suggestions. AI failure leaves the original available.
- **Points** display is paused. Lifetime, available and current calendar-quarter totals use Tehran dates. The chosen values are +1 per published daily report per group, +10 for a qualifying theme and +1 per correct vocabulary or reading answer. Reading one's own report earns no reading points. Duplicate events do not pay twice. Invalidating a report does not claw back points, and resubmitting cannot earn a second daily award. A first qualifying replacement can earn the theme bonus. No v3 action spends points. The existing leaderboard is unchanged.

## Admin workflows

| Task | Where to go |
| --- | --- |
| Restore the panel | Telegram Menu → Admin panel, or type `/panel` in your private chat. Telegram controls the icon and its location. |
| Ask about admin features | `/faq` → AI Support in private. The bot checks the Telegram sender against `ADMIN_ID`. An offline admin guide remains available if inference fails. Chat answers do not execute actions. |
| Edit individual suggestions | `/panel` → Settings → Dictionary, or Edit on the notification. Choose Deutsch for the German headword, فارسی for the Persian meaning or English for the English meaning. Type one field, review, then approve. This works for your own entries and members’ entries. |
| Edit report vocabulary | `/panel` → Words suggested → select a list → Edit → select a word when needed → choose the language. Existing translations of the other fields are retained. Changing the German word to one with a new meaning requires reviewing all languages and quiz alternatives. |
| Review feedback | `/panel` → Review suggestions. Choose a priority when accepting an idea. Use My suggestions for personal entries. Approve, decline or ask for details. The learner's reply returns to the inbox. Decisions are recorded privately. Approved submissions enter the private admin export. |
| Manage empty groups | `/d_themes` and `/e_themes` open the topic picker in private. `/panel` → Group admission controls new joins separately. Locking preserves current members and requeues active personal invitations where eligible. A different unlocked group at the same level can still accept queued users. |
| Edit Welcome or Help | Settings → Texts & Settings. Saving displays the note above the private main menu or Help text in all languages. Existing legacy drafts stay inactive until saved. Reset removes the note. |

## Reliability and data

- The upload of v2.9 is the compatibility baseline. Versioned startup creates missing tables and columns, checks duplicate-column races, and adds membership and FIFO indexes. The original duplicate `answer_text` definition in fresh SQL was corrected. V3 adds four tables for receipts, feedback, group locks and point events. A first upgrade credits existing retained theme bonuses on valid reports once. No retroactive quiz or base-report scores are invented.
- Invitations are checked for ownership, destination, expiration, bans, current consent and active status. Ordinary group messages do not bypass admission. Existing registered members retain access to locked groups. During level changes the old membership is kept until the destination is accepted. The D1 transition records cleanup for retry when Telegram is unreachable.
- The authenticated webhook stores updates before acknowledgement. Duplicate IDs are ignored. Interrupted processing has a lease and limited retries. Successfully handled payloads are cleared and receipt IDs expire after two days. The Worker reports explicit handler errors instead of replaying arbitrary side effects. Broadcast and topic jobs use D1 leases. External sends cannot be made exactly once if a Worker stops between a Telegram send and its D1 write.
- The existing two-year cleanup still applies to personal activity and analytics. Dated point events are consolidated into account totals after two years. Draft feedback expires after one day. Reports use the original 120-day cutoff. Active enforcement records remain while a ban is active. Feedback stores the original and selected submitted version, including any admin follow-up. Protect exports and admin chat history.
- The business backup includes feedback, point events, group locks, moderation, learning records, settings and logs. A failed table read stops the export. For full rollback preparation use a separate D1 export.
- AI grading includes the source report and asks the model to judge meaning, accept rewordings and distinguish changed facts. Clear matches and certain adjacent-letter typos need no inference. Iranian Persian guidance, context for selected report phrases and script checks improve vocabulary handling. Model quality still depends on the provider. Groq now uses the larger free-plan 120B model for these tasks.
- Daily and minute limits are checked together. A rejection before an AI call leaves other counters unchanged. Attempted calls, including failures, reserve estimated resources. Groq limits are 90 requests and 90,000 estimated tokens per UTC day, and 9 requests and 7,500 estimated tokens per minute. Workers AI has a 4,500 estimated neuron daily limit. OpenRouter has 22 requests per day and 9 per minute. Provider-side limits and account activity may differ. Optional Gemini has 20 requests per day, 3 per minute and 24,000 estimated tokens per minute. Token Harbor, NVIDIA, Dahl and TokenRouter are blocked.

