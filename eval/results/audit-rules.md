# ClearSpec brief audit evaluation

Run: 2026-12-17T08:36:47.029Z · set: audit (17 request + brief pairs, 93 labelled lines) · mode: rules-only

| Metric | Result | Target |
| --- | --- | --- |
| Supported/Contradicted lines without a verified request quote | 0 | 0 |
| Request analysis label clashes, same dimension: identical quotes, or the Unclear trigger word on the Confirmed quote | 0 | 0 |
| False Supported (gold Assumed/Contradicted marked Supported) | 0 | 0 |
| Assumption catch rate (gold Assumed/Contradicted marked Assumed or Contradicted) | 100.0% (46/46) | ≥ 95% |
| Contradiction recall | 100.0% (14/14) | — |
| Supported recall | 74.5% (35/47) | — |
| Evidence overlaps the gold quote (correct Supported/Contradicted lines) | 100.0% (49/49) | — |
| Label accuracy | 87.1% (81/93) | — |
| Audit time, mean / p95 / max | 19 / 163 / 163 ms | p95 < 15 s |

| Gold ↓ · predicted → | Supported | Assumed | Contradicted | Not labelled |
| --- | --- | --- | --- | --- |
| supported | 35 | 12 | 0 | 0 |
| assumed | 0 | 32 | 0 | 0 |
| contradicted | 0 | 0 | 14 | 0 |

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
| 12 | Hinglish request, agency notes: content ownership contradicted | rules-only | 2 / 3 / 1 | “Online fee payment via Razorpay” supported→assumed, “₹25,000” supported→assumed |
| 13 | Ownership (English, table): client writes the text, brief gives it to the agency's copywriter | rules-only | 1 / 2 / 1 | all passed |
| 14 | Ownership (Hinglish): request asks the provider to write content, brief puts it on the client | rules-only | 3 / 1 / 1 | all passed |
| 15 | Ownership (English): the freelancer is to shoot the photos, brief says the client supplies them | rules-only | 0 / 3 / 1 | all passed |
| 16 | Ownership agrees (English): client provides photos and descriptions on both sides, stays Supported | rules-only | 2 / 1 / 0 | all passed |
| 17 | Ownership agrees (Hinglish): photos come from the client's brother on both sides, stays Supported | rules-only | 1 / 1 / 0 | “Photos will be sent by the client's brother” supported→assumed |
