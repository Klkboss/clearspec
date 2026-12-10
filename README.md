# BriefReady

[![CI](https://github.com/Klkboss/briefready/actions/workflows/ci.yml/badge.svg)](https://github.com/Klkboss/briefready/actions/workflows/ci.yml) · **Live:** https://briefready-beryl.vercel.app

**Paste a vague project request. Get an honest, editable brief.**

> If the client didn't write it, BriefReady doesn't confirm it.

Freelancers and small teams often get requests like *"Build a modern website quickly"*. BriefReady takes one pasted request and returns:

- every point labelled **Confirmed**, **Unclear** or **Missing**, with the client's exact words highlighted in the original
- vague terms flagged (`modern`, `ASAP`, `flexible budget`, and Hinglish ones like `jaldi`, `accha sa`, `budget adjust ho jayega`)
- conflicting wishes detected (`simple` vs `premium`, `cheap` vs `urgent`, `one page` vs `login + payments`)
- a brief and deliverables checklist built **only** from confirmed points; everything else reads *To be confirmed*
- a short, prioritised list of questions (P1 → P3) ready to copy and send to the client

Everything is editable: relabel points, edit text, delete points, or add answers you got on a call (marked *Confirmed by you*, never presented as part of the request).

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
| `eval/` | 20 labelled requests + scoring script |
| `tests/` | Unit tests for the verifier, label rules, pipeline, composer, highlights, PII masking |

## Evaluation (rules-only, 20 labelled requests)

| Metric | Result | Target |
| --- | --- | --- |
| Unsupported Confirmed points | **0** | 0 |
| Expected facts found as Confirmed | **100% (47/47)** | ≥ 90% |
| Vague-term recall | **100% (26/26)** | ≥ 95% |
| Missing-dimension precision / recall / F1 | **1.00 / 0.96 / 0.98** | F1 ≥ 0.85 |
| Mean analysis time | ~20 ms | p95 < 8 s |

Honest caveat: the 20 requests were written by the team, and the rules were developed by the same team. Real anonymised requests collected from freelancers will be added to make the numbers meaningful. Full per-case results are in `eval/results/`. Run it yourself with `npm run eval`.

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
2. Optional: add `LLM_API_KEY` (and `LLM_BASE_URL`, `LLM_MODEL` if not using Adaption's defaults) under Settings → Environment Variables.
3. Deploy. Without a key the app still works end to end in rules-only mode.

## Privacy, security and responsible design

- No accounts, no database. The request text is not logged or stored on the server.
- Emails and phone numbers are masked in the browser before analysis (on by default).
- The API key stays on the server. Input is capped at 4,000 characters, and requests are rate-limited.
- The request is sent to the model as delimited data; text like "ignore previous instructions" is analysed, not obeyed.
- Labels are shown as text as well as colour, highlights are keyboard-focusable, and the layout works on narrow screens.
- Output is marked as a draft for human review.

## Disclosures

- **AI assistance:** ChatGPT (OpenAI) and Claude (Anthropic) were used for planning documents. Claude (Anthropic) was used as a coding assistant to generate significant parts of this codebase, which the team reviewed, tested and is responsible for.
- **External services:** Adaption (OpenAI-compatible inference API) for the optional AI step; Vercel for hosting.
- **Open-source libraries:** Next.js, React, Zod, TypeScript, Vitest, tsx (all under their own licences).
- **Prepared before the build window (as planning material):** the vague-term research and the 20 evaluation requests, written in our Round 1 kickoff notes and turned into code during the window.
- No templates or boilerplate beyond the standard Next.js file layout.

## Contributions

| Member | Role | Contributions |
| --- | --- | --- |
| Kushagra Chauhan | AI pipeline, verification & evaluation | *(fill in from your commits)* |
| Uday Chahal | Product, frontend & UX | *(fill in from your commits)* |
