# ClearSpec evaluation

Run: 2026-12-18T17:29:51.898Z · set: heldout (20 requests) · mode: rules-only

| Metric | Result | Target |
| --- | --- | --- |
| Unsupported Confirmed points | 0 | 0 |
| Label clashes, same dimension: identical quotes, or the Unclear trigger word on the Confirmed quote | 0 | 0 |
| AI doubts without vague words over a Confirmed fact (same dimension) | 0 | 0 |
| Expected facts found as Confirmed | 72.5% (50/69) | ≥ 90% |
| Vague-term recall | 57.1% (12/21) | ≥ 95% |
| Missing precision (strict: Missing on a covered dimension is a false positive) | 0.70 (46/66) | — |
| Missing recall | 1.00 (46/46) | — |
| Missing F1, lenient (Round 2 metric) | 1.00 | F1 ≥ 0.85 |
| Analysis time, mean / p95 / max | 12 / 86 / 87 ms | p95 < 8 s |

| # | Case | Mode | Readiness | Misses |
| --- | --- | --- | --- | --- |
| 1 | WhatsApp style, typos | rules-only | 2/12 | confirm:timetable, confirm:pay fees online, missing-fp:d3 |
| 2 | Formal, mostly complete | rules-only | 4/12 | all passed |
| 3 | Reference + weekday deadline | rules-only | 1/12 | unclear:Instagram-style, unclear:by Friday, unclear:nothing fancy, missing-fp:d3, missing-fp:d5, missing-fp:d6 |
| 4 | Range budget, approx count | rules-only | 5/12 | confirm:40 products |
| 5 | Slang vague term | rules-only | 2/12 | unclear:pop, missing-fp:d5 |
| 6 | Full Hinglish | rules-only | 3/12 | confirm:menu, confirm:Photos main de dunga, missing-fp:d4 |
| 7 | Data tool | rules-only | 3/12 | unclear:automatically, missing-fp:d3 |
| 8 | Branding job | rules-only | 1/12 | confirm:business cards, confirm:letterhead, confirm:3 concepts, missing-fp:d2 |
| 9 | Budget stated as absent | rules-only | 2/12 | confirm:donate, confirm:sign up, unclear:no budget right now, missing-fp:d3, missing-fp:d7 |
| 10 | Design-only job | rules-only | 5/12 | missing-fp:d10 |
| 11 | Lowercase, migration | rules-only | 4/12 | all passed |
| 12 | Reference + phased platform | rules-only | 3/12 | missing-fp:d3 |
| 13 | Improvement job, comparative | rules-only | 2/12 | unclear:faster, missing-fp:d12 |
| 14 | Numeric date, AI job | rules-only | 3/12 | confirm:WhatsApp, missing-fp:d9 |
| 15 | Vague feature scope | rules-only | 1/12 | unclear:usual features, missing-fp:d3 |
| 16 | SaaS-style, vague date | rules-only | 3/12 | confirm:kanban board, confirm:email reminders, unclear:sometime next quarter |
| 17 | Non-software job | rules-only | 1/12 | confirm:8 YouTube videos, confirm:captions, missing-fp:d2, missing-fp:d3 |
| 18 | Tiny urgent change | rules-only | 0/12 | confirm:banner, confirm:homepage, missing-fp:d2 |
| 19 | Dollar budget | rules-only | 3/12 | confirm:I'll send my resume and project photos, missing-fp:d4 |
| 20 | Passive-voice ownership | rules-only | 4/12 | confirm:Copy will be written by our marketing team, missing-fp:d4 |
