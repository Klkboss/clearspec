# ClearSpec

[![CI](https://github.com/Klkboss/clearspec/actions/workflows/ci.yml/badge.svg)](https://github.com/Klkboss/clearspec/actions/workflows/ci.yml) · **Live:** https://clearspec-zeta.vercel.app

**Paste a vague project request. Get an honest, editable brief.**

> If the client didn't write it, ClearSpec doesn't confirm it.

Formerly BriefReady (name used in our Round 1 plan).

Freelancers and small teams often get requests like *"Build a modern website quickly"*. ClearSpec takes one pasted request and returns:

- every point labelled **Confirmed**, **Unclear** or **Missing**, with the client's exact words highlighted in the original
- vague terms flagged (`modern`, `ASAP`, `flexible budget`, and Hinglish ones like `jaldi`, `accha sa`, `budget adjust ho jayega`)
- conflicting wishes detected (`simple` vs `premium`, `cheap` vs `urgent`, `one page` vs `login + payments`)
- a brief and deliverables checklist built **only** from confirmed points; everything else reads *To be confirmed*
- a short, prioritised list of questions (P1 → P3) ready to copy and send to the client

Everything is editable: relabel points, edit text, delete points, or add answers you got on a call (marked *Confirmed by you*, never presented as part of the request). Each brief line links back to the points it came from; hover a point to see its words in the request, or move through the points with ↑/↓.

When the client answers, paste the reply under **Client replied?** It is checked the same way, so only points the reply clearly confirms move to Confirmed (marked *From client reply*). A firm new value replaces a confirmed one ("make it 6 pages, not 4" strikes through 4 pages), a value the client rules out is removed, and a hedged one ("maybe ₹45,000") makes both Unclear with a question. The reply is shown with the same marks, and a change log ("Changed: 4 pages → 6 pages") shows what changed; it is included in the copied and downloaded brief.

Team **2611uday.chahal**: Uday Chahal, Kushagra Chauhan.

---

## How it works: the Assumption Firewall

```
Paste ─► Stage A: PROPOSE            ─► Stage B: VERIFY & LABEL               ─► Stage C: COMPOSE
         • rules engine (lexicon,        • every quote must exist in the          • brief = template filled from
           patterns, conflict pairs)       request (exact, or fuzzy ≥ 0.90          Confirmed points only
         • LLM (optional) proposes         snapped to the real words); else       • questions ranked by impact
           points + quotes as JSON         DISCARDED                             • readiness = confirmed dims / 12
                                         • deadline needs a date, budget an
                                           amount, else Unclear
                                         • vague term in quote → Unclear
                                         • uncovered dimension → Missing
```

The AI never decides what counts as Confirmed, and it never writes the brief. If the AI step fails or no key is set, the same pipeline runs **rules-only** (on the server, or in the browser if the server is unreachable).

| Folder | What's there |
| --- | --- |
| `lib/engine/` | Vague-term lexicon (English + Hinglish), conflict pairs, fact patterns, rules engine |
| `lib/llm/` | OpenAI-compatible adapter (Adaption by default), prompt, Zod schema |
| `lib/verify/` | Quote verifier (normalised exact + fuzzy match with offset mapping), label rules |
| `lib/compose/` | Merge, Missing detection, question ranking, brief/checklist/Markdown composer |
| `lib/analyze.ts` | The pipeline, shared by the API route, the browser fallback and the evaluation script |
| `components/` | Three-pane UI, highlight segmentation |
| `lib/compose/resolve.ts` | Resolve mode: merges a verified client reply into the points, with a change log |
| `eval/` | 20 labelled requests, scoring script (`run.ts`), model benchmark (`models.ts`) |
| `tests/` | Unit tests: verifier, label rules, merge, pipeline, composer, provenance, Resolve, LLM adapter errors, PII masking |
| `e2e/` | Playwright end-to-end tests (desktop + mobile) |

## Evaluation (20 labelled requests)

| Metric | Rules-only | AI + rules (`gemma-4-26b-a4b-it`) | Target |
| --- | --- | --- | --- |
| Unsupported Confirmed points | **0** | **0** | 0 |
| Expected facts found as Confirmed | **100% (47/47)** | **100% (47/47)** | ≥ 90% |
| Vague-term recall | **100% (26/26)** | **100% (26/26)** | ≥ 95% |
| Missing-dimension precision / recall / F1 | **1.00 / 0.96 / 0.98** | **1.00 / 0.96 / 0.98** | F1 ≥ 0.85 |
| Analysis time, p95 | 81 ms | 2.9 s (mean 1.7 s) | p95 < 8 s |

The AI step ran on 20/20 cases. On this set it doesn't move the headline numbers, which the rules already meet. It raises readiness on 3 cases and writes clearer claims, and the eval shows it doesn't weaken the firewall. Before a merge-rule fix found by this eval, AI mode scored only 80.9% on facts; see [docs/ROUND2.md](docs/ROUND2.md).

Honest caveat: the 20 requests were written by the team, and the rules were developed by the same team. No user testing has been run yet. Real anonymised requests collected from freelancers will be added to make the numbers meaningful. Full per-case results are in `eval/results/`. Run it yourself with `npm run eval` (rules-only) or `npm run eval:ai`. CI runs the rules-only eval on every push and fails if a target is missed.

## Run locally

```bash
npm install
cp .env.example .env.local   # optional: add an AI key; without one, rules-only mode is used
npm run dev                  # http://localhost:3000
npm test                     # unit tests
npm run eval                 # evaluation report (rules-only; exits non-zero if a target is missed)
npm run eval:ai              # same, with the AI step (reads the key from .env.local)
npm run build && npm run e2e # Playwright end-to-end tests (desktop + mobile, rules-only)
```

## Deploy (Vercel)

1. Import this GitHub repo at vercel.com → New Project (framework: Next.js, no settings needed).
2. Optional: add `LLM_API_KEY` (and `LLM_BASE_URL`, `LLM_MODEL` if not using the defaults: Adaption, `gemma-4-26b-a4b-it`) under Settings → Environment Variables.
3. Deploy. Without a key the app still works end to end in rules-only mode.

## Privacy, security and responsible design

- No accounts, no database. The request text is not logged or stored on the server. The page keeps your work in the browser tab's `sessionStorage`, so a refresh or the Back button loses nothing; it is gone when the tab closes.
- Emails and phone numbers are masked in the browser before analysis (on by default).
- The API key stays on the server. Input is capped at 4,000 characters, and requests are rate-limited.
- The request is sent to the model as delimited data; text like "ignore previous instructions" is analysed, not obeyed.
- Labels are shown as text as well as colour, highlights are keyboard-focusable, and the layout works on narrow screens.
- Output is marked as a draft for human review.

## Disclosures

- **AI assistance:** ChatGPT (OpenAI) and Claude (Anthropic) were used for planning documents. Claude (Anthropic) was used as a coding assistant to generate significant parts of this codebase, which the team reviewed, tested and is responsible for.
- **External services:** Adaption (OpenAI-compatible inference API) for the optional AI step; Vercel for hosting.
- **Open-source libraries:** Next.js, React, Zod, TypeScript, Vitest, Playwright, tsx (all under their own licences).
- **CI:** GitHub Actions.
- **Prepared before the build window (as planning material):** the vague-term research and the 20 evaluation requests, written in our Round 1 kickoff notes and turned into code during the window.
- No templates or boilerplate beyond the standard Next.js file layout.

## Contributions

| Member | Role | Contributions |
| --- | --- | --- |
| Kushagra Chauhan | AI pipeline, verification & evaluation | Adaption integration and model benchmark, merge fix, reliability layer (I-2), e2e + CI, I-1 behaviour, I-3 Resolve mode |
| Uday Chahal | Product, frontend & UX | I-1 polish, mobile, accessibility, onboarding (issues #1–#4) |

Round 2 details (architecture, decisions, eval, improvement status, limitations): [docs/ROUND2.md](docs/ROUND2.md).
