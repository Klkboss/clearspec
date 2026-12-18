# ClearSpec

[![CI](https://github.com/Klkboss/clearspec/actions/workflows/ci.yml/badge.svg)](https://github.com/Klkboss/clearspec/actions/workflows/ci.yml) · **Live:** https://clearspec-zeta.vercel.app · **Evaluation:** https://clearspec-zeta.vercel.app/evaluation

ClearSpec turns a vague client request (an email, a WhatsApp thread, a PDF) into an honest, editable project spec for freelancers and small studios.
Every point is marked **Confirmed** (quoted word for word), **Unclear** or **Missing**, and the spec is written from Confirmed points only.
Its rule: *if the client didn't write it, ClearSpec doesn't confirm it.* The AI only proposes; code checks every quote and decides every label.

![ClearSpec reviewing the "Bakery (mixed)" sample: the request marked up, margin notes and the draft spec](docs/screenshot.png)

Team **Nova**: Kushagra Chauhan, Uday Chahal. Formerly *BriefReady* (Round 1). Round 3 write-up: [docs/ROUND3.md](docs/ROUND3.md). Round 2: [docs/ROUND2.md](docs/ROUND2.md).

## Features

- **Request mark-up.** Paste one request (English, Hinglish or a mix). Each point across 12 spec dimensions is labelled Confirmed / Unclear / Missing, with the client's exact words highlighted. Vague words (`modern`, `ASAP`, `jaldi`, `budget adjust ho jayega`), hedges (`maybe`, `not sure yet`) and conflicting wishes (`simple` vs `premium`) are flagged. You can relabel, edit or dismiss any point, or add an answer from a call (shown as *Confirmed by you*).
- **Spec, checklist and questions.** The spec and deliverables checklist are filled by code from Confirmed points only, and every line says where it came from. Everything else reads *To be confirmed*. Unclear and Missing points become 5–7 questions ranked P1–P3.
- **Brief Audit.** Paste the request and a brief someone else wrote (a colleague, a template, ChatGPT). Every brief line is marked **Supported** (with the request quote), **Assumed** (not in the request) or **Contradicted**.
- **Thread and document input.** Paste a WhatsApp or email thread, or upload a PDF, DOCX or TXT (read in the browser, max 2 MB). The thread is split into messages; every fact shows the message and words it came from. A later correction (*"actually 6 pages, not 4"*) supersedes the earlier value, which stays visible and struck through. Your own proposals count only when the client agrees to them.
- **Resolve.** Paste the client's reply to your questions. Answers close open points. A firm new value **changes** a confirmed one, a value the client rules out is **removed**, and a **hedged** answer (*"maybe ₹45,000"*) leaves both values Unclear with a question. A change log records each change, the reply is highlighted, and **Undo** reverts the last reply.
- **Evaluation page** ([/evaluation](https://clearspec-zeta.vercel.app/evaluation)). Dev and frozen held-out results for every feature, rules-only and AI + rules, with safety gates and every known miss listed.
- **Send and export.** Send the questions on WhatsApp or by email in one click, copy the spec as Markdown or plain text, download `.md`, or print the spec to PDF. The change log goes into the exports.
- **First-run guide.** A short skippable tour on the first visit, label tooltips, a one-line description of each mode and helpful empty states.
- **Robustness.** Works without an AI key and when the server is down (the same pipeline runs in the browser). A refresh or the Back button keeps your work. Input limits and file errors are explained in plain words, and no action can run twice. The 8 s AI deadline means no endless spinner.

## Quick start

Needs **Node.js 22** (CI uses 22; 24 also works) and npm.

```bash
git clone https://github.com/Klkboss/clearspec.git
cd clearspec
npm ci
cp .env.example .env.local   # optional; see below
npm run dev                  # http://localhost:3000
```

**Without a key, it runs in rules-only mode.** Leave `LLM_API_KEY` empty (or skip `.env.local` entirely) and everything works end to end. The rules engine proposes the points, and the status badge says *Rules-only mode*.

**With a key, it runs in AI + rules mode.** The AI also proposes points, and code still verifies every quote. Set the variables in `.env.local`:

| Variable | Meaning | Default |
| --- | --- | --- |
| `LLM_API_KEY` | API key for an OpenAI-compatible Chat Completions provider. Empty means rules-only. | empty |
| `LLM_BASE_URL` | Provider base URL. A `localhost` URL (e.g. Ollama at `http://localhost:11434/v1`) needs no key. | `https://api.prod.adaptionlabs.ai/api/v1` (Adaption) |
| `LLM_MODEL` | Model name. It must support `response_format: json_schema`. | `gemma-4-26b-a4b-it` |
| `LLM_REASONING_EFFORT` | Only for reasoning models: `none`, `low`, `medium` or `high`. | unset |
| `LLM_TIMEOUT_MS` | Deadline for the whole AI step, retries included. After it, the rules-only result is shown. | `8000` |

`RATE_LIMIT_PER_MIN` (requests per minute per IP, default 20) is also read; the e2e suite raises it.

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server on http://localhost:3000 |
| `npm run build` / `npm start` | Production build (runs `eval:report` first) / serve it |
| `npm test` | Unit tests (Vitest) |
| `npm run typecheck` | TypeScript check |
| `npm run e2e` | Playwright end-to-end tests on desktop Chrome and an emulated Pixel 7, rules-only. Run `npm run build` first, and `npx playwright install chromium` once. |
| `npm run eval -- --file <set> --mode <rules\|ai\|both>` | Score one labelled set. Defaults: `--file eval/requests.json`, `--mode rules`. Writes `eval/results/<set>-<mode>.md` and refreshes the evaluation page data. Exits non-zero if a target is missed. `--mode ai` reads the key from `.env.local`. |
| `npm run eval:ai` | Same as `npm run eval -- --mode ai` |
| `npm run eval:report` | Rebuild `eval/results/summary.json` (the `/evaluation` page) from the saved results. Runs no model. |
| `npm run eval:models` | Latency and quote-discard benchmark of the models on the provider |

Dev sets: `eval/requests.json`, `eval/audit.json`, `eval/threads.json`, `eval/resolve.json`. The `*heldout*` sets are frozen; see [Evaluation](#evaluation).

## Project structure

```
app/
  page.tsx, layout.tsx, error.tsx   main page and error boundary
  api/analyze/route.ts              POST /api/analyze: input guards, rate limit, rules + optional AI
  evaluation/page.tsx               /evaluation, rendered from eval/results/summary.json
components/
  ClearSpec.tsx                     the app: start page, review, spec, questions, Resolve
  BriefAudit.tsx                    Brief Audit mode
  Guide.tsx                         first-run guide
  api.ts                            server call with browser fallback and timeouts
  upload.ts                         PDF / DOCX / TXT reading in the browser
  session.ts, highlight.ts, samples.ts
lib/
  analyze.ts                        the pipeline (server, browser fallback and eval all use it)
  engine/                           rules: lexicon (EN + Hinglish), patterns, conflict pairs
  llm/                              OpenAI-compatible adapter, prompts, Zod schemas
  verify/                           quote verifier (exact + fuzzy with offset map), label rules
  compose/                          merge, Missing detection, spec, questions, Resolve
  thread/                           thread splitting and per-message analysis
  audit.ts                          Brief Audit
  pii.ts                            email, phone and sender-name masking
eval/                               labelled sets, runner (run.ts), report.ts, models.ts, results/
tests/                              unit tests
e2e/                                Playwright tests and fixtures (PDF, DOCX, TXT)
docs/                               ROUND2.md, ROUND3.md, screenshot
```

## Architecture: the Assumption Firewall

```
          client text (request, thread, document, brief or reply)
                              │  PII masked in the browser
                              ▼
 ┌─ A · PROPOSE ───────────────────────────────────────────────┐
 │  rules engine (always)        +   AI (optional, 8 s deadline)│
 └──────────────────────────────┬──────────────────────────────┘
                                ▼
 ┌─ B · VERIFY & LABEL (code) ─────────────────────────────────┐
 │  every quote must exist in the text (exact, or fuzzy ≥ 0.90 │
 │  snapped to the real words), else discarded · date/amount   │
 │  guards · vague or hedged → Unclear · uncovered → Missing   │
 └──────────────────────────────┬──────────────────────────────┘
                                ▼
 ┌─ C · COMPOSE (code) ────────────────────────────────────────┐
 │  spec + checklist from Confirmed only · ranked questions ·  │
 │  provenance · change log                                    │
 └─────────────────────────────────────────────────────────────┘

 Fallbacks: AI fails or times out → server returns rules-only
            server 429 / down / 20 s timeout → same pipeline runs in the browser
```

- **Rules and AI.** The rules engine always runs, and the AI is optional. Both only propose. The AI never decides a label and never writes the spec.
- **One pipeline everywhere.** `lib/analyze.ts` runs on the server, in the browser fallback and in the evaluation runner. Brief Audit, threads and Resolve reuse the same verifier and label rules.
- **Server to browser.** If the API returns 429, fails or does not answer within 20 s, the browser runs the rules-only pipeline itself and says so.

## Testing

- **217 unit tests** (Vitest): verifier, label rules, merge, uncertainty and hedges, composer, provenance, Brief Audit, thread splitting and supersession, Resolve, the LLM adapter against a fake provider (deadline, errors, retry), PII masking, and the evaluation report.
- **170 end-to-end tests** (Playwright): 85 scenarios, each run on desktop Chrome and an emulated Pixel 7. They cover the main workflow, Brief Audit, threads and uploads, Resolve and Undo, the evaluation page and the first-run guide.
- **Robustness suite** (`e2e/robustness.e2e.ts`, 102 of the 170). It checks inputs exactly at and over each limit, pasted HTML, double clicks, actions during a run, refresh and Back, damaged, protected, scanned and oversized files, offline and slow networks, and a server that never answers.
- **CI gates** (GitHub Actions, every push and pull request): typecheck → unit tests → rules-only eval of the requests, audit and thread dev sets (each fails the build if a target or safety gate is missed) → production build → e2e. CI runs without secrets, so AI mode is checked locally with `--mode ai`.

## Evaluation

Full results, with every miss listed, are at **[/evaluation](https://clearspec-zeta.vercel.app/evaluation)**. Method and tables: [docs/ROUND3.md](docs/ROUND3.md#4-evaluation-method).

- Four features are scored against hand-labelled cases: requests, Brief Audit, threads and Resolve.
- **Dev sets** are what the rules are improved against. **Held-out sets** are frozen and never edited after their first commit. Their labels were written before any run of those sets, and nobody tunes rules or prompts against them. The Threads and Resolve dev labels were committed before their code (`901af2d`, `7f5304a`).
- Each set runs **rules-only** and **AI + rules**. **Safety gates** must be 0, for example a Confirmed point without the client's exact words, or a provider suggestion turned into a client fact.
- **Held-out requests (20, final run 18 Dec 2026), AI + rules:**
  - facts 98.6% (target ≥ 90%: met);
  - vague terms **81.0% (target ≥ 85%: missed)**;
  - unsupported Confirmed points 0.
  
  Rules-only on the same set: 72.5% facts and 57.1% vague terms.
- Every safety gate is 0 in every dev and held-out run except one. In the Resolve held-out set, a per-unit price (*"₹500 per haircut"*) is kept as a rate beside the budget, and the gold counts it as a not-fact.
- The gaps are listed in [docs/ROUND3.md §5](docs/ROUND3.md#5-results). They were found on frozen sets and deliberately not tuned.
- All sets were written by the team. A real-world set has not been collected yet and is the first roadmap item.

## Privacy

- No accounts and no database. The text is not logged or stored on the server.
- Your work is kept in the tab's `sessionStorage`, so it survives a refresh and is gone when the tab closes. `localStorage` holds only a "guide seen" flag.
- Emails, phone numbers and (in threads) sender names are masked in the browser before analysis. This is on by default.
- Uploaded files are read in the browser. Only the extracted text is sent.
- With an AI key set, the masked text is sent to that provider. The key stays on the server.
- Text inside the request is treated as data, so *"ignore previous instructions"* is analysed, not obeyed.
- Output is marked as a draft for human review.

## Limitations

- Every evaluation set was written by the team that wrote the rules. No real-world set and no user testing yet.
- English and Hinglish only. Other languages get a note and weaker results.
- Rules-only mode misses unusual paraphrases (*"make it pop"*, *"by Friday"*). The AI step covers much of this. Without it, results are weaker but never invented.
- The rate limit is in memory, per server instance, and resets on cold starts.
- Tested in Chromium (desktop and emulated mobile) only.
- Nothing is saved between sessions, by design.

## Roadmap

- **3 months:**
  - Collect and publish a 50+ real-request held-out set.
  - Direct WhatsApp and Gmail import.
- **6 months:**
  - More Indian languages.
  - A shared rate limit.
  - Saved projects and accounts.
- **12 months:**
  - A client portal for answering questions.
  - Notion and Jira export.
  - Learning from user edits.

## Deploy (Vercel)

1. Import the repo at vercel.com → New Project (Next.js, no settings needed).
2. Optional: add `LLM_API_KEY` (and `LLM_BASE_URL` / `LLM_MODEL`) under Settings → Environment Variables.
3. Deploy. Without a key the app runs rules-only.

## Disclosures

- **AI assistance:** ChatGPT (OpenAI) and Claude (Anthropic) were used for planning, code and documentation. All work was reviewed and tested by the team, which is responsible for it.
- **External services:** Adaption API (optional AI step), Vercel (hosting), GitHub Actions (CI), Figma (design).
- **Open-source libraries:** Next.js, React, Zod, pdf.js (`pdfjs-dist`), mammoth, TypeScript, Vitest, Playwright, tsx, and the Newsreader, Inter and JetBrains Mono fonts, all under their own licences.

## Team Nova

| Member | GitHub |
| --- | --- |
| Kushagra Chauhan | [Klkboss](https://github.com/Klkboss) |
| Uday Chahal | [uday2611](https://github.com/uday2611) |
