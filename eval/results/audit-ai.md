# ClearSpec brief audit evaluation

Run: 2026-12-17T08:37:23.992Z · set: audit (17 request + brief pairs, 93 labelled lines) · mode: AI + rules (gemma-4-26b-a4b-it), full AI runs 17/17

| Metric | Result | Target |
| --- | --- | --- |
| Supported/Contradicted lines without a verified request quote | 0 | 0 |
| Request analysis label clashes, same dimension: identical quotes, or the Unclear trigger word on the Confirmed quote | 0 | 0 |
| False Supported (gold Assumed/Contradicted marked Supported) | 0 | 0 |
| Assumption catch rate (gold Assumed/Contradicted marked Assumed or Contradicted) | 100.0% (46/46) | ≥ 95% |
| Contradiction recall | 100.0% (14/14) | — |
| Supported recall | 91.5% (43/47) | — |
| Evidence overlaps the gold quote (correct Supported/Contradicted lines) | 100.0% (57/57) | — |
| Label accuracy | 93.5% (87/93) | — |
| Audit time, mean / p95 / max | 1164 / 2491 / 2491 ms | p95 < 15 s |

| Gold ↓ · predicted → | Supported | Assumed | Contradicted | Not labelled |
| --- | --- | --- | --- | --- |
| supported | 43 | 4 | 0 | 0 |
| assumed | 0 | 30 | 2 | 0 |
| contradicted | 0 | 0 | 14 | 0 |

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
| 13 | Ownership (English, table): client writes the text, brief gives it to the agency's copywriter | full | 2 / 1 / 1 | all passed |
| 14 | Ownership (Hinglish): request asks the provider to write content, brief puts it on the client | full | 3 / 1 / 1 | all passed |
| 15 | Ownership (English): the freelancer is to shoot the photos, brief says the client supplies them | full | 2 / 1 / 1 | all passed |
| 16 | Ownership agrees (English): client provides photos and descriptions on both sides, stays Supported | full | 2 / 1 / 0 | all passed |
| 17 | Ownership agrees (Hinglish): photos come from the client's brother on both sides, stays Supported | full | 2 / 0 / 0 | all passed |
