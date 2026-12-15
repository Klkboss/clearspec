# ClearSpec brief audit evaluation

Run: 2026-12-15T16:25:40.867Z · set: audit (12 request + brief pairs, 79 labelled lines) · mode: AI + rules (gemma-4-26b-a4b-it), full-mode runs 12/12

| Metric | Result | Target |
| --- | --- | --- |
| Supported/Contradicted lines without a verified request quote | 0 | 0 |
| False Supported (gold Assumed/Contradicted marked Supported) | 0 | 0 |
| Assumption catch rate (gold Assumed/Contradicted marked Assumed or Contradicted) | 100.0% (39/39) | ≥ 95% |
| Contradiction recall | 100.0% (11/11) | — |
| Supported recall | 90.0% (36/40) | — |
| Evidence overlaps the gold quote (correct Supported/Contradicted lines) | 100.0% (47/47) | — |
| Label accuracy | 92.4% (73/79) | — |
| Audit time, mean / p95 / max | 1370 / 2702 / 2702 ms | p95 < 15 s |

| Gold ↓ · predicted → | Supported | Assumed | Contradicted | Not labelled |
| --- | --- | --- | --- | --- |
| supported | 36 | 4 | 0 | 0 |
| assumed | 0 | 26 | 2 | 0 |
| contradicted | 0 | 0 | 11 | 0 |

| # | Case | Mode | S / A / C | Misses |
| --- | --- | --- | --- | --- |
| 1 | ChatGPT bakery brief: invented pages, timeline, name | full | 3 / 7 / 0 | all passed |
| 2 | Agency template: page count and budget contradicted, earlier launch date | full | 2 / 2 / 2 | all passed |
| 3 | Table brief: platform and late date contradicted, budget inside range | full | 1 / 1 / 3 | “Razorpay and PayPal” assumed→contradicted, “Rs. 40,000” supported→assumed |
| 4 | Hinglish request, English ChatGPT brief: cross-language paraphrase | full | 5 / 2 / 1 | all passed |
| 5 | Hinglish request with a negation (no iOS), numbered list, deadline as 'Deadline X' | full | 3 / 3 / 1 | “Attendance tracking” supported→assumed |
| 6 | Non-website job (podcast editing): rate contradicted, invented extras | full | 3 / 2 / 2 | “trimmed to 30 minutes” assumed→contradicted |
| 7 | Faithful prose brief by a colleague: everything Supported (over-flagging check) | full | 5 / 0 / 0 | all passed |
| 8 | Prompt injection inside the brief; dollar budget contradicted | full | 3 / 2 / 1 | all passed |
| 9 | Vague request, brief makes everything concrete (catch rate) | full | 0 / 6 / 0 | “Website build plan” supported→assumed |
| 10 | Mobile app: late go-live contradicted, lakh vs Indian-grouped rupees, invented framework | full | 5 / 2 / 1 | all passed |
| 11 | Non-website job (BI dashboard), prose: tool contradicted, earlier date fine | full | 3 / 1 / 1 | all passed |
| 12 | Hinglish request, agency notes: content ownership contradicted | full | 3 / 2 / 1 | “₹25,000” supported→assumed |
