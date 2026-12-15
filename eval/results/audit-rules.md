# ClearSpec brief audit evaluation

Run: 2026-12-15T16:28:05.816Z · set: audit (12 request + brief pairs, 79 labelled lines) · mode: rules-only

| Metric | Result | Target |
| --- | --- | --- |
| Supported/Contradicted lines without a verified request quote | 0 | 0 |
| False Supported (gold Assumed/Contradicted marked Supported) | 0 | 0 |
| Assumption catch rate (gold Assumed/Contradicted marked Assumed or Contradicted) | 100.0% (39/39) | ≥ 95% |
| Contradiction recall | 90.9% (10/11) | — |
| Supported recall | 72.5% (29/40) | — |
| Evidence overlaps the gold quote (correct Supported/Contradicted lines) | 100.0% (39/39) | — |
| Label accuracy | 84.8% (67/79) | — |
| Audit time, mean / p95 / max | 40 / 252 / 252 ms | p95 < 15 s |

| Gold ↓ · predicted → | Supported | Assumed | Contradicted | Not labelled |
| --- | --- | --- | --- | --- |
| supported | 29 | 11 | 0 | 0 |
| assumed | 0 | 28 | 0 | 0 |
| contradicted | 0 | 1 | 10 | 0 |

| # | Case | Mode | S / A / C | Misses |
| --- | --- | --- | --- | --- |
| 1 | ChatGPT bakery brief: invented pages, timeline, name | rules-only | 2 / 8 / 0 | “Photos will be provided” supported→assumed |
| 2 | Agency template: page count and budget contradicted, earlier launch date | rules-only | 2 / 2 / 2 | all passed |
| 3 | Table brief: platform and late date contradicted, budget inside range | rules-only | 2 / 1 / 2 | all passed |
| 4 | Hinglish request, English ChatGPT brief: cross-language paraphrase | rules-only | 3 / 4 / 1 | “Digital menu” supported→assumed, “Client will send photos” supported→assumed |
| 5 | Hinglish request with a negation (no iOS), numbered list, deadline as 'Deadline X' | rules-only | 3 / 3 / 1 | “Attendance tracking” supported→assumed |
| 6 | Non-website job (podcast editing): rate contradicted, invented extras | rules-only | 1 / 5 / 1 | “Filler-word removal” supported→assumed, “Raw footage” supported→assumed |
| 7 | Faithful prose brief by a colleague: everything Supported (over-flagging check) | rules-only | 4 / 1 / 0 | “register through a form” supported→assumed |
| 8 | Prompt injection inside the brief; dollar budget contradicted | rules-only | 3 / 2 / 1 | all passed |
| 9 | Vague request, brief makes everything concrete (catch rate) | rules-only | 1 / 5 / 0 | all passed |
| 10 | Mobile app: late go-live contradicted, lakh vs Indian-grouped rupees, invented framework | rules-only | 4 / 3 / 1 | “Resident login and dues dashboard” supported→assumed |
| 11 | Non-website job (BI dashboard), prose: tool contradicted, earlier date fine | rules-only | 2 / 2 / 1 | “Excel files, refreshed weekly” supported→assumed |
| 12 | Hinglish request, agency notes: content ownership contradicted | rules-only | 2 / 4 / 0 | “Online fee payment via Razorpay” supported→assumed, “Content to be written by us” contradicted→assumed, “₹25,000” supported→assumed |
