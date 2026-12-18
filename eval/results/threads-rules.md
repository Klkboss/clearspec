# ClearSpec thread evaluation

Run: 2026-12-17T12:52:28.842Z · set: threads (17 threads, 91 gold facts) · mode: rules-only

| Metric | Result | Target |
| --- | --- | --- |
| Unsupported Confirmed points | 0 | 0 |
| Label clashes, same dimension: identical quotes, or the Unclear trigger word on the Confirmed quote | 0 | 0 |
| AI doubts without vague words over a Confirmed fact (same dimension) | 0 | 0 |
| Facts from provider messages that the client did not acknowledge | 0 (gold “not facts” hit: 0) | 0 |
| Threads split correctly (message count, senders, times) | 100.0% (17/17) | 100% |
| Provenance: found facts attributed to the right message, exact offsets | 100.0% (79/79) | 100% |
| False supersessions (Superseded on a fact the client did not replace) | 0 of 5 | 0 |
| Supersession recall (gold superseded facts marked Superseded, linked to the newer fact) | 100.0% (5/5) | — |
| Hedge recall (earlier value Unclear, linked to the later hedge) | 75.0% (3/4) | — |
| Acknowledged proposals found as Unclear, agreed in the right message | 80.0% (8/10) | — |
| Gold facts found (any label) | 86.8% (79/91) | — |
| Status accuracy (gold label and link) | 85.7% (78/91) | — |
| Thread analysis time, mean / p95 / max | 16 / 242 / 242 ms | p95 < 20 s |

| # | Case | Mode | Messages | Misses |
| --- | --- | --- | --- | --- |
| 1 | Indian iOS export (dd/mm/yy, seconds, U+202F before AM/PM, U+200E marks); encryption notice and image omitted skipped; 'Actually … not 3' supersedes the page count; added pages do not supersede; provider echo is not a fact | rules-only | 6 | all passed |
| 2 | Android export (mm/dd/yy, U+00A0 before PM); encryption notice, <Media omitted> and deleted message skipped; a later hedged date does not supersede, both become Unclear | rules-only | 5 | all passed |
| 3 | 24-hour time, 4-digit year, sender with parentheses; 'ok' acknowledges the provider's proposal (Unclear, agreed in chat); a later provider message with no acknowledgement gives no facts | rules-only | 5 | not found: “business cards”, not found: “pastel pink and brown” |
| 4 | Hinglish; iOS 24-hour with seconds; 'theek hai 👍' and 'haan' are acknowledgements of the provider message right before them | rules-only | 6 | all passed |
| 5 | mm/dd/yy bracket format with a plain space before AM; provider proposals with no acknowledgement (the client replies with a question) give no facts | rules-only | 4 | all passed |
| 6 | Outlook From/Sent/To/Subject blocks pasted newest first, numbered oldest first; the '>' line duplicates message 1 and is removed; 'now ₹80,000, not ₹60,000' supersedes the budget | rules-only | 3 | not found: “donations page”, not found: “English and Hindi” |
| 7 | Plain blank-line thread (toggle on, no senders, every message is the client's); added pages must NOT supersede earlier pages; 'Actually change the deadline to' supersedes the date | rules-only | 5 | all passed |
| 8 | Indian Android export (lowercase am, U+202F); Hinglish feature list grows over three messages and nothing is superseded; 'haan, payment gateway…' is more than an acknowledgement | rules-only | 6 | not found: “WhatsApp reminders” |
| 9 | Hinglish correction '4 nahi, 6 pages karo' supersedes the page count; image omitted skipped; provider request with no acknowledgement | rules-only | 4 | all passed |
| 10 | Group chat: join notice skipped; two provider-side senders; 'sounds good' acknowledges a proposal; a reply that starts with 'Yes' but says more is not an acknowledgement | rules-only | 5 | not found: “white and gold palette”, not found: “we own karanevents.example” |
| 11 | Gmail 'On … wrote:' reply chain where the nested '>' quotes are the ONLY copy of older messages (not duplicates), so they become messages 1 and 2; the client restates the proposal in her own words, so it is Confirmed from message 3 | rules-only | 3 | not found: “join a challenge”, not found: “log workouts” |
| 12 | mm/dd/yy bracket without seconds, U+202F; 'Change the go-live to' supersedes the date; a later vague budget does not supersede the amount, both become Unclear | rules-only | 5 | all passed |
| 13 | The provider writes first, so the client must be picked explicitly (the default would choose the provider); multi-line message keeps its continuation lines; 'yes' acknowledges a provider question | rules-only | 5 | not found: “weekly and monthly views”, not found: “user logins” |
| 14 | Hinglish plain thread (toggle on); a later hedged count ('shayad', 'abhi decide nahi') does not supersede, both become Unclear | rules-only | 3 | “30 products” unclear→confirmed, not found: “shayad 50” |
| 15 | Plain thread (toggle on); a hedged Hinglish deadline ('shayad', 'pakka nahi') is Unclear only; 'around' before money keeps the budget Confirmed | rules-only | 3 | all passed |
| 16 | Hinglish plain thread (toggle on); a later approximate count ('lagbhag 12 pages') does not supersede, both become Unclear; 'around' + date and 'sure nahi' are hedges | rules-only | 3 | all passed |
| 17 | AI doubt check (Hinglish plain thread): plain facts with no vague words; an AI doubt without vague words must not cover them | rules-only | 3 | all passed |
