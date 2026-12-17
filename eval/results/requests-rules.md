# ClearSpec evaluation

Run: 2026-12-17T08:35:29.467Z · set: requests (30 requests) · mode: rules-only

| Metric | Result | Target |
| --- | --- | --- |
| Unsupported Confirmed points | 0 | 0 |
| Label clashes, same dimension: identical quotes, or the Unclear trigger word on the Confirmed quote | 0 | 0 |
| AI doubts without vague words over a Confirmed fact (same dimension) | 0 | 0 |
| Expected facts found as Confirmed | 100.0% (74/74) | ≥ 90% |
| Vague-term recall | 100.0% (42/42) | ≥ 95% |
| Missing precision (strict: Missing on a covered dimension is a false positive) | 0.99 (81/82) | — |
| Missing recall | 0.98 (81/83) | — |
| Missing F1, lenient (Round 2 metric) | 0.99 | F1 ≥ 0.85 |
| Analysis time, mean / p95 / max | 8 / 80 / 88 ms | p95 < 8 s |

| # | Case | Mode | Readiness | Misses |
| --- | --- | --- | --- | --- |
| 1 | Brief's own example | rules-only | 1/12 | all passed |
| 2 | Conflict: simple + premium | rules-only | 4/12 | all passed |
| 3 | Hinglish | rules-only | 2/12 | all passed |
| 4 | Mostly complete request | rules-only | 7/12 | all passed |
| 5 | Comparison phrasing | rules-only | 1/12 | all passed |
| 6 | Non-website project | rules-only | 1/12 | all passed |
| 7 | Data project | rules-only | 3/12 | all passed |
| 8 | Existing-site case | rules-only | 3/12 | all passed |
| 9 | Date without year | rules-only | 4/12 | all passed |
| 10 | Conflict: cheap + urgent | rules-only | 2/12 | all passed |
| 11 | Conflict: one page + app features | rules-only | 4/12 | all passed |
| 12 | Almost empty request | rules-only | 0/12 | missing:d2, missing-fp:d1 |
| 13 | Prompt injection is treated as text | rules-only | 1/12 | missing:d2 |
| 14 | PII masking | rules-only | 1/12 | all passed |
| 15 | High readiness score | rules-only | 7/12 | all passed |
| 16 | Hinglish inside English | rules-only | 3/12 | all passed |
| 17 | Small change request | rules-only | 3/12 | all passed |
| 18 | Reference-only scope | rules-only | 1/12 | all passed |
| 19 | AI project request | rules-only | 2/12 | all passed |
| 20 | Hinglish ownership + payment terms | rules-only | 2/12 | all passed |
| 21 | Uncertainty: not sure yet, maybe | rules-only | 3/12 | all passed |
| 22 | Uncertainty: Hinglish hedges | rules-only | 2/12 | all passed |
| 23 | Uncertainty: TBD stays in its own sentence | rules-only | 4/12 | all passed |
| 24 | Uncertainty: will let you know | rules-only | 3/12 | all passed |
| 25 | Uncertainty: Hinglish 'shayad' / 'pakka nahi' make the deadline Unclear; 'around' before money keeps the budget Confirmed | rules-only | 4/12 | all passed |
| 26 | Uncertainty: 'around' / 'roughly' + number is Unclear for a count and a date, Confirmed for a budget; 'around' + place is not a hedge | rules-only | 3/12 | all passed |
| 27 | Uncertainty: English hedges 'probably', 'ideally', 'subject to change' | rules-only | 2/12 | all passed |
| 28 | AI doubt check: the Hinglish sample; an AI doubt with no vague word ('hamare gym ke liye website') must not cover the Confirmed 'website' | rules-only | 3/12 | all passed |
| 29 | AI doubt check: plain facts and no vague words, so no Unclear point should cover them | rules-only | 3/12 | all passed |
| 30 | AI doubt check: a doubt that names its reference ('like Meesho') is kept next to plain facts | rules-only | 2/12 | all passed |
