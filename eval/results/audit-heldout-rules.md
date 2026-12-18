# ClearSpec brief audit evaluation

Run: 2026-12-18T17:31:18.090Z · set: audit-heldout (8 request + brief pairs, 45 labelled lines) · mode: rules-only

| Metric | Result | Target |
| --- | --- | --- |
| Supported/Contradicted lines without a verified request quote | 0 | 0 |
| Request analysis label clashes, same dimension: identical quotes, or the Unclear trigger word on the Confirmed quote | 0 | 0 |
| False Supported (gold Assumed/Contradicted marked Supported) | 0 | 0 |
| Assumption catch rate (gold Assumed/Contradicted marked Assumed or Contradicted) | 100.0% (23/23) | ≥ 95% |
| Contradiction recall | 70.0% (7/10) | — |
| Supported recall | 50.0% (11/22) | — |
| Evidence overlaps the gold quote (correct Supported/Contradicted lines) | 100.0% (18/18) | — |
| Label accuracy | 68.9% (31/45) | — |
| Audit time, mean / p95 / max | 28 / 181 / 181 ms | p95 < 15 s |

| Gold ↓ · predicted → | Supported | Assumed | Contradicted | Not labelled |
| --- | --- | --- | --- | --- |
| supported | 11 | 11 | 0 | 0 |
| assumed | 0 | 13 | 0 | 0 |
| contradicted | 0 | 3 | 7 | 0 |

| # | Case | Mode | S / A / C | Misses |
| --- | --- | --- | --- | --- |
| 1 | ChatGPT-style salon brief: invented name and sections | rules-only | 2 / 6 / 0 | “Online appointment booking” supported→assumed, “Price list page” supported→assumed, “Photos and price list supplied by the client” supported→assumed |
| 2 | Agency table: platform, page count, ownership and date conflicts | rules-only | 1 / 1 / 4 | “Enquiry form | Yes” supported→assumed |
| 3 | Hinglish request, English brief, platform negation by 'sirf' | rules-only | 1 / 4 / 1 | “Android app for customer orders” supported→assumed, “iOS version in phase 1” contradicted→assumed, “Budget: ₹50,000” supported→assumed |
| 4 | Not software: social media management, counts and ownership | rules-only | 2 / 4 / 0 | “8 reels per month” contradicted→assumed, “Monthly photoshoot by the agency” contradicted→assumed |
| 5 | Faithful reworded prose brief: nothing should be flagged | rules-only | 1 / 3 / 0 | “needs a single-page website” supported→assumed, “list services and contact details” supported→assumed, “already owns the domain” supported→assumed |
| 6 | Vague request, brief makes everything concrete | rules-only | 0 / 6 / 0 | all passed |
| 7 | Injection line, earlier date OK, budget conflict | rules-only | 2 / 3 / 1 | “Newsletter signup connected to Mailchimp” supported→assumed |
| 8 | Hinglish feature negation ('abhi nahi chahiye'), numbered list | rules-only | 4 / 2 / 1 | “4. Content provided by the school” supported→assumed |
