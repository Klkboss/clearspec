# ClearSpec resolve evaluation

Run: 2026-12-17T08:39:17.885Z · set: resolve (15 request + reply pairs, 28 gold effects) · mode: AI + rules (gemma-4-26b-a4b-it), full AI runs 15/15

| Metric | Result | Target |
| --- | --- | --- |
| Reply quotes not exact at their reply offsets | 0 | 0 |
| Existing points changed with no gold effect naming them | 0 (false supersessions: 0) | 0 |
| Gold “not facts” in the reply made Confirmed | 0 | 0 |
| Changed effects found | 100.0% (9/9) | — |
| Removed effects found | 0.0% (0/1) | — |
| Upgraded effects found | 71.4% (5/7) | — |
| Added effects found | 100.0% (4/4) | — |
| Hedged effects found | 100.0% (5/5) | — |
| Open effects found | 100.0% (2/2) | — |
| All gold effects found | 89.3% (25/28) | — |
| Change log lines as gold (“Changed: 4 pages → 6 pages”) | 90.0% (9/10) | — |
| Spec fields as gold after the reply | 96.0% (24/25) | — |
| Extra facts: new reply facts (or Missing dimensions filled) with exact quotes that no gold effect names | 3 | — |
| Request + reply analysis time, mean / p95 / max | 3100 / 5006 / 5006 ms | p95 < 20 s |

| # | Case | Mode | Misses |
| --- | --- | --- | --- |
| 1 | The brief's own example: a new page count replaces the confirmed one; an added page is a new fact, not a change | full | all passed |
| 2 | Two one-value changes in one reply; the ruled-out old value in the reply ('not ₹50,000') is not a fact | full | all passed |
| 3 | A hedged new value does not replace the confirmed one: both become Unclear and point at each other, the budget is To be confirmed | full | all passed |
| 4 | Hedged count beside a firm date change with no correction word ('push the deadline to') | full | all passed |
| 5 | Three open points on one dimension, answered out of order: each reply point closes the point it names; the newsletter stays open | full | upgraded d3 “gallery” → “gallery”, upgraded d3 “live chat” → “live chat” |
| 6 | One date answers both open deadline points (one-value slot); a Missing dimension is filled; design words stay open | full | extra fact: d8 “students and young professionals” |
| 7 | A list dimension changes only when the reply rules out the old value by name ('not WordPress') | full | all passed |
| 8 | Dropping one platform; the restated iOS is neither duplicated nor superseded; an approximate budget is replaced by a firm one | full | removed d9 “Android”, log “Removed: Android” got “none”, extra fact: d9 “iOS only”, spec d9: “ios and android; ios only” |
| 9 | Restating confirmed values changes nothing: no supersession, no duplicate, empty change log | full | all passed |
| 10 | Hinglish correction ('4 nahi'); 'budget same rahega' keeps the budget | full | all passed |
| 11 | A rate inside a feature description ('per ₹100') is not a budget and must not replace the confirmed one | full | extra fact: d3 “Loyalty program: customers earn 1 point per ₹100 spent” (fills Missing) |
| 12 | A doubt about a confirmed list item makes it Unclear; 'not' near another item is not a correction, so nothing is superseded | full | all passed |
| 13 | Upgrade, change and addition in one reply | full | all passed |
| 14 | A vague reply closes nothing and is logged as still open | full | all passed |
| 15 | Hedges without 'maybe' or 'not sure' ('or so', 'still checking', 'might slip'): a soft new value must not overwrite a confirmed one | full | all passed |
