# ClearSpec thread evaluation

Run: 2026-12-16T18:56:21.777Z · set: threads-heldout (8 threads, 47 gold facts) · mode: AI + rules (gemma-4-26b-a4b-it), full-mode runs 7/8

| Metric | Result | Target |
| --- | --- | --- |
| Unsupported Confirmed points | 0 | 0 |
| Facts from provider messages that the client did not acknowledge | 0 (gold “not facts” hit: 0) | 0 |
| Threads split correctly (message count, senders, times) | 100.0% (8/8) | 100% |
| Provenance: found facts attributed to the right message, exact offsets | 100.0% (45/45) | 100% |
| False supersessions (Superseded on a fact the client did not replace) | 0 of 3 | 0 |
| Supersession recall (gold superseded facts marked Superseded, linked to the newer fact) | 100.0% (3/3) | — |
| Hedge recall (earlier value Unclear, linked to the later hedge) | 100.0% (2/2) | — |
| Acknowledged proposals found as Unclear, agreed in the right message | 77.8% (7/9) | — |
| Gold facts found (any label) | 95.7% (45/47) | — |
| Status accuracy (gold label and link) | 95.7% (45/47) | — |
| Thread analysis time, mean / p95 / max | 2608 / 4460 / 4460 ms | p95 < 20 s |

| # | Case | Mode | Messages | Misses |
| --- | --- | --- | --- | --- |
| 1 | Indian Android export dd/mm/yy with U+202F before lowercase am; Hinglish 'Actually ... kar dete hain' supersedes budget; added feature does not supersede | full | 5 | all passed |
| 2 | iOS export with seconds; 'chalega' acknowledges a provider proposal (Unclear, never Confirmed); a later provider offer with no acknowledgement must not leak | full | 5 | all passed |
| 3 | Gmail chain pasted newest first; nested quotes are the only copy of older messages; provider suggestion not a client fact; later date supersedes the deadline without a cue word | full | 3 | all passed |
| 4 | Plain toggled English thread; FAQ section is an addition, not a replacement; a hedged later date ('not sure yet') makes both dates Unclear | full | 4 | all passed |
| 5 | Android mm/dd/yy group chat with two provider-side people and U+202F; 'ok' acknowledges the proposal right before it; a provider question without acknowledgement must not leak | full | 5 | all passed |
| 6 | iOS 24-hour export without seconds; image omitted skipped; Hinglish '3 nahi, 5 screens' supersedes the screen count | rules-only | 3 | AI fallback: AI step skipped: the AI service is busy (rate limit reached). Showing the rules-only analysis (still fully verified). |
| 7 | Outlook blocks newest first; a later hedged budget ('might', 'not decided yet') makes both budgets Unclear; provider offer must not leak | full | 3 | all passed |
| 8 | Provider writes first; a bare emoji acknowledgement agrees to the proposal (Unclear); client's own later message is Confirmed | full | 3 | not found: “2 menu variants”, not found: “1 table tent” |
