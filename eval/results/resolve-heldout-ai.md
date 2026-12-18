# ClearSpec resolve evaluation

Run: 2026-12-18T17:33:14.747Z · set: resolve-heldout (8 request + reply pairs, 11 gold effects) · mode: AI + rules (gemma-4-26b-a4b-it), full AI runs 8/8

| Metric | Result | Target |
| --- | --- | --- |
| Reply quotes not exact at their reply offsets | 0 | 0 |
| Existing points changed with no gold effect naming them | 0 (false supersessions: 0) | 0 |
| Gold “not facts” in the reply made Confirmed | 1 | 0 |
| Changed effects found | 100.0% (4/4) | — |
| Removed effects found | 0.0% (0/1) | — |
| Upgraded effects found | 66.7% (2/3) | — |
| Added effects found | 0.0% (0/0) | — |
| Hedged effects found | 100.0% (1/1) | — |
| Open effects found | 100.0% (2/2) | — |
| All gold effects found | 81.8% (9/11) | — |
| Change log lines as gold (“Changed: 4 pages → 6 pages”) | 80.0% (4/5) | — |
| Spec fields as gold after the reply | 84.6% (11/13) | — |
| Extra facts: new reply facts (or Missing dimensions filled) with exact quotes that no gold effect names | 4 | — |
| Request + reply analysis time, mean / p95 / max | 2853 / 4769 / 4769 ms | p95 < 20 s |

| # | Case | Mode | Misses |
| --- | --- | --- | --- |
| 1 | Two firm changes in one reply: page count and launch date | full | all passed |
| 2 | Hinglish budget correction ('X nahi, Y rakho'); 'same rahenge' keeps pages | full | all passed |
| 3 | Hedged new date ('could be', 'still deciding') does not replace the confirmed one | full | all passed |
| 4 | Removal of a list item with no replacement | full | removed d2 “blog”, log “Removed” got “none”, extra fact: d1 “only the store”, extra fact: d2 “blog”, spec d2: “20 products and a blog; blog” |
| 5 | Several open items on one dimension: the reply confirms one; a vague deadline gets a date | full | upgraded d3 “online booking” → “online booking” |
| 6 | A vague reply closes nothing | full | all passed |
| 7 | A Missing dimension is filled; a restated budget changes nothing | full | all passed |
| 8 | Platform swap ('instead of'); a per-unit price in the reply is not the budget | full | extra fact: d3 “show that on the price page” (fills Missing), extra fact: d7 “₹500 per haircut”, not a fact: “₹500” (d7), spec d7: “₹30,000; ₹500 per haircut” |
