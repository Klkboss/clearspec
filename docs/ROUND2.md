# BriefReady: Round 2 submission

Team **2611uday.chahal**: Kushagra Chauhan ([Klkboss](https://github.com/Klkboss)), Uday Chahal ([uday2611](https://github.com/uday2611))

- **Live app:** https://briefready-beryl.vercel.app (no login; click a sample to start)
- **Repository:** https://github.com/Klkboss/briefready
- **CI:** [![CI](https://github.com/Klkboss/briefready/actions/workflows/ci.yml/badge.svg)](https://github.com/Klkboss/briefready/actions/workflows/ci.yml)

## 1. Architecture

The core idea is the **Assumption Firewall**: the language model only *proposes* points. Code checks every quote against the text, code decides what counts as Confirmed, and a template writes the brief. If the AI step fails or no key is set, the same pipeline runs rules-only.

```mermaid
flowchart LR
  subgraph Browser
    UI[Three-pane UI<br/>review, override, Resolve]
    PII[PII masking]
    LOCAL[Same pipeline,<br/>rules-only fallback]
  end
  subgraph Server["Next.js API route /api/analyze (Vercel)"]
    GUARD[Input guards<br/>empty 400, &gt;4,000 chars 413,<br/>rate limit 429]
    subgraph A["Stage A: propose"]
      RULES[Rules engine<br/>lexicon EN + Hinglish,<br/>patterns, conflict pairs]
      LLM[LLM adapter<br/>json_schema, 8 s deadline]
    end
    subgraph B["Stage B: verify and label"]
      VER[Quote verifier<br/>exact, or fuzzy ≥ 0.90<br/>snapped to real words]
      LAB[Label rules<br/>date / amount guards,<br/>vague term → Unclear]
      MERGE[Merge + Missing<br/>detection]
    end
    subgraph C["Stage C: compose (code only)"]
      BRIEF[Brief, checklist,<br/>ranked questions,<br/>provenance]
    end
  end
  ADAPTION[(Adaption API<br/>gemma-4-26b-a4b-it)]

  UI --> PII --> GUARD --> RULES & LLM
  LLM <--> ADAPTION
  LLM -- proposals --> VER --> LAB --> MERGE
  RULES --> MERGE --> BRIEF --> UI
  LLM -. "failure or timeout" .-> MERGE
  UI -. "429, timeout or server down" .-> LOCAL --> UI
  UI -- "client reply (I-3)" --> GUARD
```

The client's reply in Resolve mode (I-3) goes through **the same path**. Its quotes are verified against the reply text, and `applyReply` (`lib/compose/resolve.ts`) merges the result into the current points.

### Main technical decisions

| Decision | Why |
| --- | --- |
| The LLM proposes; code verifies, labels and composes | A freelancer can't trust a brief that might contain invented facts. Every Confirmed point must quote the client's real words; the eval checks this (0 unsupported Confirmed points) and CI fails if it doesn't hold. |
| The rules engine always runs; the LLM is optional | The app keeps working with no key, with a provider outage, or under rate limits. The same pipeline runs on the server, in the eval and in the browser. |
| Merge rule: Unclear wins, **except** when the rules engine confirmed exact words and only the LLM doubts a wider span | Found through the eval. With the AI on, fact recall fell to **80.9%** (38/47) because an LLM Unclear point such as "Build a modern website" deleted the rules' Confirmed "website". Now both are kept: the fact stays in the brief and the question is still asked. Recall is back to 100%. |
| Model chosen by measurement (`npm run eval:models`) | The previous default, `glm-5.2`, timed out on 2 of 4 samples. See the benchmark in §2. |
| One 8 s deadline for the whole AI step, retries included | Before, each of up to 3 calls had its own 25 s timeout (worst case ~75 s). Now the user waits at most 8 s on the server, after which they get a verified rules-only result. |
| Three fallback layers | (1) AI fails → server returns rules-only with a plain reason; (2) server 429, timeout (20 s) or unreachable → the browser runs the pipeline locally; (3) input guards return clear 400/413 errors. Provider error bodies are never shown to users. |
| Eval as a CI gate | `npm run eval` exits non-zero if any target is missed, so a regression in the firewall can't be merged unnoticed. |
| Provenance comes from the composer | `composeBrief` returns the ids of the Confirmed points behind each field (`sourceIds`) and whether a value came from a reply or from the user, so the UI and the Markdown export can say where each line came from. |
| Resolve mode reuses the pipeline | A client's reply is just more client text. Only Confirmed reply points change anything, so vague answers ("next month", "flexible") and injected instructions leave points open. |

## 2. APIs, models, libraries and services

**AI (optional):** [Adaption](https://adaptionlabs.ai), an OpenAI-compatible API (`https://api.prod.adaptionlabs.ai/api/v1`): `GET /models` and `POST /chat/completions` with `response_format: json_schema` (strict). Any OpenAI-compatible provider works via `LLM_BASE_URL` / `LLM_MODEL`, including local Ollama.

**Model: `gemma-4-26b-a4b-it`.** Benchmark on the 4 UI samples (`npm run eval:models`, 10 Dec 2026). "Discarded" counts proposed quotes the verifier rejected.

| Model (setting) | json_schema | Latency per sample | Discarded quotes |
| --- | --- | --- | --- |
| glm-5.2 (old default) | yes | 19.7 s, timeout, timeout, 21.1 s (30 s limit) | 0 |
| glm-5.3-flash | yes | 7.4–26.6 s | 0 |
| glm-5.3-flash, `reasoning_effort=none` | yes | mean 2.5 s, max 4.0 s | 0 |
| deepseek-v4-flash | yes | 5.7–29.9 s | 0 |
| deepseek-v4-flash, `reasoning_effort=none` | yes | mean 4.0 s, max 4.9 s | 0 |
| qwen3.8-27b, `reasoning_effort=low` | yes | mean 5.3 s, max 7.1 s | 0 |
| gemma-4-31b-it | yes | mean 5.0 s, max 5.7 s | 0 |
| **gemma-4-26b-a4b-it** | **yes** | **2.2–3.4 s** | **0** |

On the full 20-case eval, `gemma-4-26b-a4b-it` ran in AI mode on 20/20 cases. `glm-5.3-flash` (`none`) ran on 5/20: the provider rate-limited the rest (HTTP 429), and those correctly fell back to rules-only.

**Libraries:** Next.js 15.5.29, React 19.1.10, Zod 3.25.76 (validates model output), TypeScript 5.9.2, Vitest 3.2.7, Playwright 1.65.2, tsx 4.20.5. Next/React were bumped from 15.5.4/19.1.1 to close the React Flight RCE advisory before deploying.

**Services:** Vercel (hosting; the key is stored as a Secret env var), GitHub (code, issues), GitHub Actions (CI).

## 3. Evaluation

20 labelled requests (`eval/requests.json`), scored by `eval/run.ts`. Both runs used the code at the time of this submission; full per-case tables are in [`eval/results/`](../eval/results/).

| Metric | Rules-only | AI + rules (gemma-4-26b-a4b-it) | Target |
| --- | --- | --- | --- |
| Runs that used the AI step | n/a | 20/20 | n/a |
| Unsupported Confirmed points | **0** | **0** | 0 |
| Expected facts found as Confirmed | 100% (47/47) | 100% (47/47) | ≥ 90% |
| Vague-term recall | 100% (26/26) | 100% (26/26) | ≥ 95% |
| Missing-dimension precision / recall / F1 | 1.00 / 0.96 / 0.98 | 1.00 / 0.96 / 0.98 | F1 ≥ 0.85 |
| Analysis time, mean / p95 / max | 12 / 81 / 90 ms | 1,664 / 2,886 / 2,911 ms | p95 < 8 s |
| Same AI run, before the merge fix | n/a | facts 80.9% (38/47) | ≥ 90% |

**What the AI adds:** on this set it doesn't change the headline metrics, which the rules already meet. It raises readiness on 3 cases where it confirmed facts the rules missed (case 9: 4 → 5/12, case 15: 7 → 8/12, case 16: 3 → 4/12), writes clearer claims, and covers phrasings outside the lexicon (e.g. "local families" as an audience in a client reply). The eval mainly shows that adding the AI does not weaken the firewall.

**Live check (production, 10 Dec 2026):** 15 consecutive requests for the "Well specified" sample all ran in AI mode, at 2.4–3.4 s wall time.

**Tests:** 35 unit tests (verifier, label rules, merge, pipeline, composer, provenance, Resolve, LLM adapter errors and deadline against a fake provider, PII) and 22 Playwright end-to-end tests on desktop and Pixel 7 (main workflow, empty and oversized input, prompt injection, 429 and server-down fallback, I-1 hover/provenance/keyboard, I-3 Resolve). All run in CI on every push.

## 4. Status of the three improvements

| Improvement | Status | What's done | What's left |
| --- | --- | --- | --- |
| **I-1** Source-linked review and human override | **Done (behaviour); polish open** | Quote highlights; relabel, edit, delete, answer Missing points ("Confirmed by you"); two-way hover between points and spans; every brief line links to the points it came from; ↑/↓ and j/k keyboard navigation; the brief and export mark each fact's origin (request, client reply, you). | Visual polish, mobile layout and an accessibility pass: issues [#1](https://github.com/Klkboss/briefready/issues/1)–[#4](https://github.com/Klkboss/briefready/issues/4) (Uday). |
| **I-2** Reliability layer | **Done** | 8 s AI deadline; plain-language AI errors; rules-only fallback on the server and in the browser; input guards (400/413/429); prompt-injection and oversized-input tests; eval harness with p95 and a CI gate; Playwright e2e; GitHub Actions. | Durable rate limiting (see limitations). |
| **I-3** Resolve mode | **Partial: first version** | "Client replied?" box; same pipeline with quotes verified against the reply; Unclear/Missing points upgrade to Confirmed with a "From client reply" badge; new facts are added without duplicates; change log; brief, readiness and questions recompute; 7 unit tests and 1 e2e test. | Handle replies that *contradict* a confirmed fact; highlight reply quotes inside the reply; undo a reply; add the change log to the export. |

## 5. Known limitations

- **The eval set is small and written by us.** The 20 requests and the rules came from the same team, so 100% scores overstate real-world accuracy. We have **not yet run user testing**; anonymised real requests from freelancers are planned.
- **Missing-dimension recall is 0.96.** In cases 12 and 13, "everything" is flagged Unclear for Deliverables instead of Missing; the question is still asked.
- **Resolve matches by dimension only.** A confirmed reply point closes the first open point in its dimension. With two open points in the same dimension, one stays open. A reply that changes an already-confirmed fact is added beside it, not flagged as a conflict.
- **The rate limit is in-memory, per server instance**, and resets on cold starts. That's fine for a demo but not for abuse protection; a shared store (e.g. Upstash/Redis) is the upgrade.
- **Provider rate limits:** the Adaption account limits inference per user. Under load, users get the rules-only result with an explanation.
- **One unexplained slow request:** while testing the live site, one analysis took 23.9 s; 15 follow-up requests took 2.4–3.4 s. The server deadline (8 s) and the browser timeout (20 s) now bound this.
- **Dependency advisories left open:** Zod 3 (fix needs Zod 4; Zod only parses size-capped model output), PostCSS (build-time only, our own CSS), and Vitest/tinypool (dev-only, not deployed).
- **Deploys are made with `vercel deploy --prod`;** pushes to GitHub don't auto-deploy yet (the Vercel GitHub app isn't connected to the repo).
- **AI mode is not tested in CI**, which runs rules-only with no secrets. AI behaviour is checked by `npm run eval:ai` locally.

## 6. Contributions

From `git shortlog -sn` including the commit that adds this document (regenerate with `git shortlog -sn HEAD`):

| Member | Role | Commits | Contributions |
| --- | --- | --- | --- |
| Kushagra Chauhan | AI pipeline, verification and evaluation | 10 | Repo setup; Adaption integration and model benchmark; merge-rule fix; AI deadline and error handling; e2e and CI; I-1 behaviour; I-3 Resolve mode; docs |
| Uday Chahal | Product, frontend and UX | 0 so far | Owner of I-1 polish, mobile, accessibility and onboarding ([#1](https://github.com/Klkboss/briefready/issues/1)–[#4](https://github.com/Klkboss/briefready/issues/4)) |

**AI assistance:** Claude (Anthropic) was used as a coding assistant for much of this round's code. Those commits carry a `Co-Authored-By: Claude` trailer. The team reviewed and tested the code and is responsible for it.
