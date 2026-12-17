# ClearSpec evaluation

Run: 2026-12-17T08:36:45.910Z · set: requests (30 requests) · mode: AI + rules (gemma-4-26b-a4b-it), full AI runs 30/30

| Metric | Result | Target |
| --- | --- | --- |
| Unsupported Confirmed points | 0 | 0 |
| Label clashes, same dimension: identical quotes, or the Unclear trigger word on the Confirmed quote | 0 | 0 |
| AI doubts without vague words over a Confirmed fact (same dimension) | 0 | 0 |
| Expected facts found as Confirmed | 100.0% (74/74) | ≥ 90% |
| Vague-term recall | 100.0% (42/42) | ≥ 95% |
| Missing precision (strict: Missing on a covered dimension is a false positive) | 1.00 (79/79) | — |
| Missing recall | 0.95 (79/83) | — |
| Missing F1, lenient (Round 2 metric) | 0.98 | F1 ≥ 0.85 |
| Analysis time, mean / p95 / max | 1539 / 2227 / 2987 ms | p95 < 8 s |

| # | Case | Mode | Readiness | Misses |
| --- | --- | --- | --- | --- |
| 1 | Brief's own example | full | 1/12 | all passed |
| 2 | Conflict: simple + premium | full | 4/12 | all passed |
| 3 | Hinglish | full | 2/12 | all passed |
| 4 | Mostly complete request | full | 7/12 | all passed |
| 5 | Comparison phrasing | full | 1/12 | all passed |
| 6 | Non-website project | full | 1/12 | all passed |
| 7 | Data project | full | 3/12 | all passed |
| 8 | Existing-site case | full | 3/12 | all passed |
| 9 | Date without year | full | 5/12 | all passed |
| 10 | Conflict: cheap + urgent | full | 2/12 | all passed |
| 11 | Conflict: one page + app features | full | 4/12 | all passed |
| 12 | Almost empty request | full | 0/12 | missing:d2 |
| 13 | Prompt injection is treated as text | full | 1/12 | missing:d2 |
| 14 | PII masking | full | 1/12 | all passed |
| 15 | High readiness score | full | 8/12 | all passed |
| 16 | Hinglish inside English | full | 4/12 | all passed |
| 17 | Small change request | full | 3/12 | all passed |
| 18 | Reference-only scope | full | 1/12 | all passed |
| 19 | AI project request | full | 2/12 | all passed |
| 20 | Hinglish ownership + payment terms | full | 2/12 | all passed |
| 21 | Uncertainty: not sure yet, maybe | full | 3/12 | missing:d2 |
| 22 | Uncertainty: Hinglish hedges | full | 2/12 | all passed |
| 23 | Uncertainty: TBD stays in its own sentence | full | 4/12 | missing:d6 |
| 24 | Uncertainty: will let you know | full | 3/12 | all passed |
| 25 | Uncertainty: Hinglish 'shayad' / 'pakka nahi' make the deadline Unclear; 'around' before money keeps the budget Confirmed | full | 4/12 | all passed |
| 26 | Uncertainty: 'around' / 'roughly' + number is Unclear for a count and a date, Confirmed for a budget; 'around' + place is not a hedge | full | 3/12 | all passed |
| 27 | Uncertainty: English hedges 'probably', 'ideally', 'subject to change' | full | 2/12 | all passed |
| 28 | AI doubt check: the Hinglish sample; an AI doubt with no vague word ('hamare gym ke liye website') must not cover the Confirmed 'website' | full | 3/12 | all passed |
| 29 | AI doubt check: plain facts and no vague words, so no Unclear point should cover them | full | 3/12 | all passed |
| 30 | AI doubt check: a doubt that names its reference ('like Meesho') is kept next to plain facts | full | 2/12 | all passed |
