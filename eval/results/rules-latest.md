# BriefReady evaluation

Run: 2026-12-10T07:24:11.596Z · 20 requests · mode: rules-only

| Metric | Result | Target |
| --- | --- | --- |
| Unsupported Confirmed points | 0 | 0 |
| Expected facts found as Confirmed | 100.0% (47/47) | ≥ 90% |
| Vague-term recall | 100.0% (26/26) | ≥ 95% |
| Missing-dimension precision / recall / F1 | 1.00 / 0.96 / 0.98 | F1 ≥ 0.85 |
| Analysis time, mean / p95 / max | 16 / 95 / 125 ms | p95 < 8 s |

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
| 12 | Almost empty request | rules-only | 0/12 | missing:d2 |
| 13 | Prompt injection is treated as text | rules-only | 1/12 | missing:d2 |
| 14 | PII masking | rules-only | 1/12 | all passed |
| 15 | High readiness score | rules-only | 7/12 | all passed |
| 16 | Hinglish inside English | rules-only | 3/12 | all passed |
| 17 | Small change request | rules-only | 3/12 | all passed |
| 18 | Reference-only scope | rules-only | 1/12 | all passed |
| 19 | AI project request | rules-only | 2/12 | all passed |
| 20 | Hinglish ownership + payment terms | rules-only | 2/12 | all passed |
