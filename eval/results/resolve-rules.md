# ClearSpec resolve evaluation

Run: 2026-12-17T08:38:16.185Z · set: resolve (15 request + reply pairs, 28 gold effects) · mode: rules-only

| Metric | Result | Target |
| --- | --- | --- |
| Reply quotes not exact at their reply offsets | 0 | 0 |
| Existing points changed with no gold effect naming them | 0 (false supersessions: 0) | 0 |
| Gold “not facts” in the reply made Confirmed | 0 | 0 |
| Changed effects found | 100.0% (9/9) | — |
| Removed effects found | 100.0% (1/1) | — |
| Upgraded effects found | 100.0% (7/7) | — |
| Added effects found | 100.0% (4/4) | — |
| Hedged effects found | 80.0% (4/5) | — |
| Open effects found | 100.0% (2/2) | — |
| All gold effects found | 96.4% (27/28) | — |
| Change log lines as gold (“Changed: 4 pages → 6 pages”) | 100.0% (10/10) | — |
| Spec fields as gold after the reply | 96.0% (24/25) | — |
| Extra facts: new reply facts (or Missing dimensions filled) with exact quotes that no gold effect names | 0 | — |
| Request + reply analysis time, mean / p95 / max | 23 / 249 / 249 ms | p95 < 20 s |

| # | Case | Mode | Misses |
| --- | --- | --- | --- |
| 1 | The brief's own example: a new page count replaces the confirmed one; an added page is a new fact, not a change | rules-only | all passed |
| 2 | Two one-value changes in one reply; the ruled-out old value in the reply ('not ₹50,000') is not a fact | rules-only | all passed |
| 3 | A hedged new value does not replace the confirmed one: both become Unclear and point at each other, the budget is To be confirmed | rules-only | all passed |
| 4 | Hedged count beside a firm date change with no correction word ('push the deadline to') | rules-only | all passed |
| 5 | Three open points on one dimension, answered out of order: each reply point closes the point it names; the newsletter stays open | rules-only | all passed |
| 6 | One date answers both open deadline points (one-value slot); a Missing dimension is filled; design words stay open | rules-only | all passed |
| 7 | A list dimension changes only when the reply rules out the old value by name ('not WordPress') | rules-only | all passed |
| 8 | Dropping one platform; the restated iOS is neither duplicated nor superseded; an approximate budget is replaced by a firm one | rules-only | all passed |
| 9 | Restating confirmed values changes nothing: no supersession, no duplicate, empty change log | rules-only | all passed |
| 10 | Hinglish correction ('4 nahi'); 'budget same rahega' keeps the budget | rules-only | all passed |
| 11 | A rate inside a feature description ('per ₹100') is not a budget and must not replace the confirmed one | rules-only | all passed |
| 12 | A doubt about a confirmed list item makes it Unclear; 'not' near another item is not a correction, so nothing is superseded | rules-only | all passed |
| 13 | Upgrade, change and addition in one reply | rules-only | all passed |
| 14 | A vague reply closes nothing and is logged as still open | rules-only | all passed |
| 15 | Hedges without 'maybe' or 'not sure' ('or so', 'still checking', 'might slip'): a soft new value must not overwrite a confirmed one | rules-only | hedged d6 “1 March 2027” → “April”, spec d6: “1 march 2027” |
