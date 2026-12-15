# ClearSpec evaluation

Run: 2026-12-15T12:44:32.821Z · set: heldout (20 requests) · mode: AI + rules (gemma-4-26b-a4b-it), full-mode runs 20/20

| Metric | Result | Target |
| --- | --- | --- |
| Unsupported Confirmed points | 0 | 0 |
| Expected facts found as Confirmed | 100.0% (69/69) | ≥ 90% |
| Vague-term recall | 90.5% (19/21) | ≥ 95% |
| Missing precision (strict: Missing on a covered dimension is a false positive) | 0.88 (45/51) | — |
| Missing recall | 0.98 (45/46) | — |
| Missing F1, lenient (Round 2 metric) | 0.98 | F1 ≥ 0.85 |
| Analysis time, mean / p95 / max | 1618 / 2234 / 2953 ms | p95 < 8 s |

| # | Case | Mode | Readiness | Misses |
| --- | --- | --- | --- | --- |
| 1 | WhatsApp style, typos | full | 3/12 | all passed |
| 2 | Formal, mostly complete | full | 4/12 | all passed |
| 3 | Reference + weekday deadline | full | 1/12 | missing-fp:d5 |
| 4 | Range budget, approx count | full | 6/12 | all passed |
| 5 | Slang vague term | full | 2/12 | all passed |
| 6 | Full Hinglish | full | 4/12 | missing-fp:d4 |
| 7 | Data tool | full | 4/12 | unclear:automatically |
| 8 | Branding job | full | 2/12 | all passed |
| 9 | Budget stated as absent | full | 2/12 | missing-fp:d3 |
| 10 | Design-only job | full | 6/12 | all passed |
| 11 | Lowercase, migration | full | 4/12 | all passed |
| 12 | Reference + phased platform | full | 3/12 | all passed |
| 13 | Improvement job, comparative | full | 2/12 | unclear:faster, missing-fp:d12 |
| 14 | Numeric date, AI job | full | 4/12 | missing-fp:d9 |
| 15 | Vague feature scope | full | 1/12 | all passed |
| 16 | SaaS-style, vague date | full | 5/12 | all passed |
| 17 | Non-software job | full | 4/12 | all passed |
| 18 | Tiny urgent change | full | 1/12 | all passed |
| 19 | Dollar budget | full | 4/12 | missing:d2, missing-fp:d4 |
| 20 | Passive-voice ownership | full | 5/12 | all passed |
