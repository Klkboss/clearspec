# BriefReady evaluation

Run: 2026-12-10T08:20:03.041Z · 20 requests · mode: AI + rules (gemma-4-26b-a4b-it), full-mode runs 20/20

| Metric | Result | Target |
| --- | --- | --- |
| Unsupported Confirmed points | 0 | 0 |
| Expected facts found as Confirmed | 100.0% (47/47) | ≥ 90% |
| Vague-term recall | 100.0% (26/26) | ≥ 95% |
| Missing-dimension precision / recall / F1 | 1.00 / 0.96 / 0.98 | F1 ≥ 0.85 |
| Analysis time, mean / p95 / max | 1664 / 2886 / 2911 ms | p95 < 8 s |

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
