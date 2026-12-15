# ClearSpec brief audit evaluation

Run: 2026-12-15T16:37:14.813Z · set: audit-heldout (8 request + brief pairs, 45 labelled lines) · mode: AI + rules (gemma-4-26b-a4b-it), full-mode runs 8/8

| Metric | Result | Target |
| --- | --- | --- |
| Supported/Contradicted lines without a verified request quote | 0 | 0 |
| False Supported (gold Assumed/Contradicted marked Supported) | 1 | 0 |
| Assumption catch rate (gold Assumed/Contradicted marked Assumed or Contradicted) | 95.7% (22/23) | ≥ 95% |
| Contradiction recall | 90.0% (9/10) | — |
| Supported recall | 95.5% (21/22) | — |
| Evidence overlaps the gold quote (correct Supported/Contradicted lines) | 100.0% (30/30) | — |
| Label accuracy | 93.3% (42/45) | — |
| Audit time, mean / p95 / max | 1327 / 2368 / 2368 ms | p95 < 15 s |

| Gold ↓ · predicted → | Supported | Assumed | Contradicted | Not labelled |
| --- | --- | --- | --- | --- |
| supported | 21 | 1 | 0 | 0 |
| assumed | 0 | 12 | 1 | 0 |
| contradicted | 1 | 0 | 9 | 0 |

| # | Case | Mode | S / A / C | Misses |
| --- | --- | --- | --- | --- |
| 1 | ChatGPT-style salon brief: invented name and sections | full | 5 / 3 / 0 | all passed |
| 2 | Agency table: platform, page count, ownership and date conflicts | full | 3 / 0 / 3 | “Written by the agency” contradicted→supported |
| 3 | Hinglish request, English brief, platform negation by 'sirf' | full | 2 / 2 / 2 | “Budget: ₹50,000” supported→assumed |
| 4 | Not software: social media management, counts and ownership | full | 3 / 1 / 2 | all passed |
| 5 | Faithful reworded prose brief: nothing should be flagged | full | 4 / 0 / 0 | all passed |
| 6 | Vague request, brief makes everything concrete | full | 1 / 4 / 1 | “Budget ₹3,00,000” assumed→contradicted |
| 7 | Injection line, earlier date OK, budget conflict | full | 3 / 2 / 1 | all passed |
| 8 | Hinglish feature negation ('abhi nahi chahiye'), numbered list | full | 5 / 1 / 1 | all passed |
