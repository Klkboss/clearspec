# ClearSpec: Round 3

Team **Nova**: Kushagra Chauhan ([Klkboss](https://github.com/Klkboss)), Uday Chahal ([uday2611](https://github.com/uday2611))

- **Live app:** https://clearspec-zeta.vercel.app
- **Evaluation page:** https://clearspec-zeta.vercel.app/evaluation
- **Repository:** https://github.com/Klkboss/clearspec · how to run it: [README](../README.md#quick-start)

This document covers what we committed to in Round 2 and what we delivered. It also lists what we fixed and how we measured it.

## 1. The three committed improvements

Each improvement is quoted verbatim from our Round 2 submission (*Nova_ClearSpec_Round2.pdf*, §8), followed by what was delivered and how it was tested.

### Improvement 1 · Brief Audit mode

> Paste the client’s request **and** any brief written by someone else (a colleague, an agency template or ChatGPT). ClearSpec checks every line of that brief against the request and marks it **Supported** (with the source quote), **Assumed** (not in the request) or **Contradicted**. It reuses the quote verifier on a new problem: catching invented requirements before they reach a quote or contract.
>
> **Done when:** a pasted brief is split into lines, each line is labelled with evidence or marked Assumed, and the audit is covered by unit, e2e and eval tests (e.g. a ChatGPT-written bakery brief whose invented pages and timeline are flagged).

**Delivered** (`lib/audit.ts`, `components/BriefAudit.tsx`; commits `82b5cc0`, `13e3ca5`)
- A second mode, *Check a brief*, takes the request and a brief of up to 8,000 characters. The brief is split into lines (bullets, numbered items, sentences), and up to 60 lines are checked. Each line is labelled **Supported**, **Assumed** or **Contradicted**.
- Supported and Contradicted lines show the request quote behind them. The quote is checked by the same verifier as the main mode, so a verdict without the client's exact words is impossible.
- An ownership check catches briefs that change who does the work. For example, the request says *"Content will come from our team"* but the brief says *"Written by the agency"*. English and Hinglish are both handled.
- The AI step is optional here too. Without it, or if it fails, the audit runs rules-only, on the server or in the browser.
- A one-click *ChatGPT bakery brief* sample. The assumptions can be copied as questions for the client.

**Tested**
- 27 unit tests (`tests/audit.test.ts`).
- 3 e2e scenarios on desktop and mobile (`e2e/audit.e2e.ts`), including *"a ChatGPT bakery brief's invented pages and timeline are flagged"* and server-down fallback. More audit edge cases are in the robustness suite.
- Eval: dev set `eval/audit.json` (17 request + brief pairs, 93 labelled lines) and a frozen held-out set. CI runs the dev set rules-only and fails on any missed target.

**Status: done.**

### Improvement 2 · Thread and document input with per-message provenance

> Accept a full email or WhatsApp thread, or an uploaded PDF / DOCX / TXT, instead of one message. ClearSpec splits it into messages, traces every point to the message and words it came from, and handles later messages that change earlier ones (“actually make it 5 pages, not 3” supersedes the old count and shows the change).
>
> **Done when:** a pasted thread and an uploaded document both work, every point shows its source message, superseded facts are marked, and tests cover splitting, provenance and supersession.

**Delivered** (`lib/thread/split.ts`, `lib/thread/analyze.ts`, `components/upload.ts`; commit `712629d`, labels first in `901af2d`)
- Pasted WhatsApp exports, email threads and blank-line-separated messages are split into messages with sender and time. Threads can be up to 20,000 characters and 40 messages.
- PDF, DOCX and TXT files up to 2 MB are read **in the browser** with pdf.js and mammoth. Only the extracted text is sent. A long document is split into parts, and parts that disagree become a conflict.
- Every point carries its message and exact character offsets. The UI shows a timeline, and each note says which message it came from.
- **Supersession:** a later correction marks the earlier fact *Superseded* (struck through) and links it to the newer one.
- A later *hedge* (*"maybe 6"*) makes both values Unclear instead of replacing one.
- **Provider messages:** your own proposals never become client facts. One the client agreed to (*"ok"*) is kept as Unclear, *agreed in chat*.
- Sender names in threads are masked along with emails and phone numbers.

**Tested**
- 37 unit tests (`tests/thread.test.ts`): splitting, provenance offsets, supersession, hedges and acknowledged proposals.
- 7 e2e scenarios with real fixture files (`e2e/fixtures/`): a pasted WhatsApp thread, TXT, DOCX and PDF uploads, a file over 2 MB, and API validation. The robustness suite adds damaged, password-protected and scanned PDFs.
- Eval: dev set `eval/threads.json` (17 threads, 91 gold facts). Its labels were committed in `901af2d`, before any thread code. There is also a frozen held-out set. CI runs the dev set rules-only.

**Status: done.**

### Improvement 3 · Real-world accuracy, measured on held-out data

> Collect 50+ real anonymised requests from freelancers (English, Hinglish, and non-website jobs like design, video and data), keep them as a frozen held-out set, and improve prompting, merge logic, the uncertainty handling from §7 and the lexicon until AI + rules reaches **≥ 90% fact recall and ≥ 85% vague-term recall on held-out data** (rules-only today: 73.9% / 57.1%), with zero unsupported Confirmed points.
>
> **Done when:** the held-out set and its results are published in the repository and linked from the app’s Evaluation link, with the targets met or the gap reported honestly.

**The 50+ real-request set was not collected in the time available; accuracy is measured on four frozen held-out sets (requests, audit, threads, resolve); a real-world set is the first roadmap item.** The held-out sets are frozen and never edited after their first commit, and their labels were written before any run of those sets. The Threads and Resolve dev labels were committed before their code (`901af2d`, `7f5304a`).

**Delivered**
- **Held-out sets:** requests (with a dimension label on every gold entry, `42bd392`), Brief Audit (`82b5cc0`), threads (`712629d`) and Resolve (`98dae2a`, never run before the final evaluation).
- **Uncertainty handling from §7:** clause-level uncertainty (`42bd392`) and English + Hinglish hedge words (`1b13e67`). *"Hosting, not sure yet"* is now Unclear, and a hedged value is never Confirmed.
- **Merge logic:**
  - rule + AI duplicates are removed;
  - a single point is kept for an approximate budget;
  - an AI "Unclear" with no vague word over a confirmed fact is dropped and logged (`7e52f6f`).
- **Prompting:** the AI step retries once on badly formatted output (`759ffaf`).
- **Stricter scoring:** strict Missing precision (a Missing flag on a topic the client covered is an error), plus new safety gates. These are label clashes and bare AI doubts for requests and threads, and false Supported for Brief Audit.
- **Published and linked:** the [/evaluation](https://clearspec-zeta.vercel.app/evaluation) page is linked from the app's top bar (`29af1db`). It is generated from `eval/results/` and lists every set, both modes and every miss.
- The real-world section of that page says it was not collected in Round 3.

**Tested:** `tests/uncertainty.test.ts` (13), `tests/firewall.test.ts` (35), `tests/report.test.ts` (3, including that the page data matches the committed results), and `e2e/evaluation.e2e.ts`.

**Status: partial.** The final held-out run (18 Dec 2026) on the 20 held-out requests, AI + rules:
- fact recall **98.6%** (68/69): target ≥ 90% **met**;
- vague-term recall **81.0%** (17/21): target ≥ 85% **missed**;
- unsupported Confirmed points **0**: target **met**.

Rules-only on the same set: 72.5% facts and 57.1% vague terms (Round 2: 73.9% / 57.1%). The real-world set is not collected. Details and gaps are in §5.

## 2. Round 2 loose ends closed

These are the items from Round 2 §7 ("What does not work yet") and `docs/ROUND2.md` §5.

| Round 2 limitation | Round 3 |
| --- | --- |
| *A mention is not always a decision*: "Hosting, not sure yet" was Confirmed | **Closed.** Uncertainty phrases and hedges make the clause Unclear (`tests/uncertainty.test.ts`). |
| Resolve: with two open points in a dimension, a reply closes only the first | **Closed.** Replies are matched by their words, not only by dimension. A test closes two open points out of order and leaves a third open. |
| Resolve: a reply that contradicts a confirmed fact is added beside it | **Closed.** A firm new value is logged as **Changed** (old value struck through), a ruled-out value as **Removed**, and a hedged one makes both values Unclear (`759ffaf`, 30 tests in `tests/resolve.test.ts`). |
| The change log is not in the Markdown export | **Closed.** It is in the Markdown, plain-text and PDF exports. |
| Reply quotes not highlighted in the reply | **Closed.** The reply is shown with the same marks. |
| Missing-dimension scoring "being made stricter" | **Closed.** Strict Missing precision and recall are reported next to the Round 2 lenient F1. |
| Rate limit in memory | **Open.** It is now configurable (`RATE_LIMIT_PER_MIN`) but still in memory per instance. |
| Undo covers only the last reply | **Open**, unchanged. |
| Tested in Chromium only | **Open.** |
| No user testing yet | **Open.** It is part of the first roadmap item. |

## 3. Robustness and usability

### Robustness (`cb287f6`, `0c4ac75`, `7e52f6f`)

- A refresh keeps the start page, the review, your edits and the reply (`sessionStorage`). Back and Forward move between the start page and the review. Saved state that can't be shown gives a *Start over* page, never a blank screen (`app/error.tsx`).
- Inputs exactly at each limit (4,000-character request, 20,000-character thread, 8,000-character brief, 2 MB file) are accepted, and one character or byte more is refused with a plain message. Masking that pushes text over a limit is explained before sending.
- Damaged, password-protected, scanned (no text) and oversized files each get their own message.
- Double clicks send one request. While a run is in progress, Analyse, the samples, upload and the mode switch are locked.
- Replacing edited work (a new request, a sample, an upload) asks first. The confirmation works from the keyboard.
- When offline, the analysis runs in the browser and says so. A server that never answers is cut off after 20 s with a result. A 500 error gets a plain message.
- Pasted HTML and Markdown are shown as text, never run.

**Tested:** `e2e/robustness.e2e.ts`, 51 scenarios run on desktop and mobile (102 tests).

### Usability (`c599a79`)

- A first-run guide that steps through the page, can be skipped, works from the keyboard and reopens from *Show guide*.
- Every label chip explains itself in one sentence on hover, focus or tap. Each mode tab says what it does.
- Empty states say what to do next.
- **Send the questions** on WhatsApp or by email, with the ranked questions as the text.
- **Download PDF** prints a clean spec (spec, checklist, questions and change log, without the app around it).

**Tested:** `e2e/guide.e2e.ts`, 6 scenarios on desktop and mobile.

## 4. Evaluation method

- **What is scored.** Four features against hand-labelled cases:
  - requests: Confirmed / Unclear / Missing;
  - Brief Audit: Supported / Assumed / Contradicted;
  - threads: provenance, supersession, hedges and provider messages;
  - Resolve: changed / removed / upgraded / added / hedged / still open, the change log and the spec after the reply.
- **Dev vs held-out.** The *dev* set is what the rules and prompts are improved against. Nobody tunes rules or prompts against the *held-out* set; label doubts are reported, not fixed. It measures how ClearSpec does on cases it was not built around.
- **What git shows.**
  - The held-out sets are frozen and never edited after their first commit: requests `42bd392`, audit `82b5cc0`, threads `712629d`, Resolve `98dae2a`. Each has exactly one commit in `git log`.
  - Their labels were written before any run of those sets.
  - The Threads and Resolve dev labels were committed before their code (`901af2d`, `7f5304a`). Two Resolve dev corrections (`ba169fc`, `1a0ffe4`) were made after a review, still before the Resolve code changes (`759ffaf`).
  - Held-out results were regenerated as the code changed (requests and audit on 15–16 Dec, after `13e3ca5` and `1b13e67`). The Resolve held-out set was first run in the final evaluation on 18 Dec.
- **Two modes.** Each set runs **rules-only** (what CI checks on every push) and **AI + rules** (`gemma-4-26b-a4b-it` on Adaption). In AI runs, a case that hits the provider's rate limit is retried, so every case reaches the model.
- **Safety gates** must be 0. They count what would make a spec dishonest:
  - a Confirmed point without the client's exact words;
  - a label clash on the same words;
  - an AI doubt hiding a plain fact;
  - a provider suggestion turned into a client fact;
  - a false supersession;
  - a false Supported line;
  - a reply change without exact reply words.
- **Run it:** `npm run eval -- --file eval/<set>.json --mode both`. Results are written to `eval/results/<set>-<mode>.md`, and the `/evaluation` page is rebuilt from them.

## 5. Results

The dev results are from 17 Dec 2026. The held-out results are from the final run on 18 Dec 2026. Both are in `eval/results/` and on the `/evaluation` page.

**All gaps below were found on frozen held-out sets and deliberately not tuned.** Fixing them against these sets would turn them into dev sets. They go into the next round's dev work, to be measured on a fresh held-out set.

### Requests

| Metric | Dev · rules (30) | Dev · AI + rules (30) | Held-out · rules (20) | Held-out · AI + rules (20) | Target |
| --- | --- | --- | --- | --- | --- |
| Unsupported Confirmed points | **0** | **0** | **0** | **0** | 0 |
| Label clashes / bare AI doubts | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 |
| Expected facts found as Confirmed | 100% (74/74) | 100% (74/74) | 72.5% (50/69) | **98.6% (68/69)** | held-out AI + rules ≥ 90% |
| Vague-term recall | 100% (42/42) | 100% (42/42) | 57.1% (12/21) | **81.0% (17/21)** | held-out AI + rules ≥ 85% |
| Missing precision / recall (strict) | 0.99 / 0.98 | 1.00 / 0.95 | 0.70 / 1.00 | 0.85 / 0.98 | n/a |
| Time, p95 | 81 ms | 2.2 s | 86 ms | 2.2 s | < 8 s |
| Round 2 baseline (rules-only held-out) | n/a | n/a | facts 73.9% (51/69), vague 57.1% (12/21) | not run | n/a |

**Gaps**
- **Vague-term recall: 81.0% with AI + rules misses the ≥ 85% Round 3 target.** The four misses are *"pop"*, *"automatically"*, *"faster"* and *"usual features"*. The same set scored 90.5% (19/21) on 16 Dec. The drop is partly AI run-to-run variance. It is also partly the stricter rule added on 17 Dec (`7e52f6f`), which drops AI doubts that contain no vague word.
- **"~40 products" is now Unclear by design.** "~" marks an estimate, but the gold label says Confirmed. This is the one fact missed with AI + rules, and it is also missed rules-only.
- Rules-only flags some topics Missing that the client covered in unusual wording (strict Missing precision 0.70). The AI step raises this to 0.85.

### Brief Audit

| Metric | Dev · rules (17 pairs, 93 lines) | Dev · AI + rules | Held-out · rules (8 pairs, 45 lines) | Held-out · AI + rules | Target |
| --- | --- | --- | --- | --- | --- |
| Supported/Contradicted without a verified quote | **0** | **0** | **0** | **0** | 0 |
| False Supported | **0** | **0** | **0** | **0** | 0 |
| Invented lines caught (Assumed or Contradicted) | 100% (46/46) | 100% (46/46) | 100% (23/23) | 100% (23/23) | ≥ 95% |
| Contradiction recall | 100% (14/14) | 100% (14/14) | 70.0% (7/10) | 100% (10/10) | n/a |
| Supported recall (faithful lines left alone) | 74.5% (35/47) | 91.5% (43/47) | 50.0% (11/22) | 95.5% (21/22) | n/a |
| Label accuracy | 87.1% (81/93) | 93.5% (87/93) | 68.9% (31/45) | 95.6% (43/45) | n/a |

**Gaps**
- **Rules-only over-flags.** Half of the faithful held-out lines are marked Assumed (Supported recall 50.0%), and 3 of 10 contradictions are marked only Assumed. The error is always in the safe direction: no invented line passes as Supported.
- With AI + rules, two lines get the wrong label. A budget backed by a Hinglish request is marked Assumed instead of Supported. A made-up budget is marked Contradicted instead of Assumed; it is still flagged.

### Threads

| Metric | Dev · rules (17 threads, 91 facts) | Dev · AI + rules | Held-out · rules (8 threads, 47 facts) | Held-out · AI + rules | Target |
| --- | --- | --- | --- | --- | --- |
| Unsupported Confirmed / provider leaks / false supersessions | **0 / 0 / 0** | **0 / 0 / 0** | **0 / 0 / 0** | **0 / 0 / 0** | 0 |
| Threads split correctly | 100% (17/17) | 100% (17/17) | 100% (8/8) | 100% (8/8) | 100% |
| Provenance (right message, exact offsets) | 100% (79/79) | 100% (89/89) | 100% (38/38) | 100% (45/45) | 100% |
| Supersession recall | 100% (5/5) | 100% (5/5) | 100% (3/3) | 100% (3/3) | n/a |
| Hedge recall | 75% (3/4) | 75% (3/4) | 100% (2/2) | 100% (2/2) | n/a |
| Agreed proposals found | 80% (8/10) | 80% (8/10) | 77.8% (7/9) | 77.8% (7/9) | n/a |
| Gold facts found / status accuracy | 86.8% / 85.7% | 97.8% / 96.7% | 80.9% / 80.9% | 95.7% / 95.7% | n/a |

**Gaps**
- With AI + rules, one thread loses two facts (*"2 menu variants"*, *"1 table tent"*). In that thread the provider writes first and the client agrees with only an emoji.
- Rules-only misses 9 of 47 facts.

### Resolve

| Metric | Dev · rules (15 pairs, 28 effects) | Dev · AI + rules | Held-out · rules (8 pairs, 11 effects) | Held-out · AI + rules | Target |
| --- | --- | --- | --- | --- | --- |
| Reply quotes not exact / false supersessions / non-facts confirmed | **0 / 0 / 0** | **0 / 0 / 0** | 0 / 0 / **1** | 0 / 0 / **1** | 0 |
| All gold effects found | 96.4% (27/28) | 89.3% (25/28) | 81.8% (9/11) | 81.8% (9/11) | n/a |
| Removed effects found | 100% (1/1) | 0% (0/1) | 0% (0/1) | 0% (0/1) | n/a |
| Change log lines as gold | 100% (10/10) | 90% (9/10) | 80% (4/5) | 80% (4/5) | n/a |
| Spec fields as gold after the reply | 96% (24/25) | 96% (24/25) | 84.6% (11/13) | 84.6% (11/13) | n/a |

**Gaps**
- **"We don't want the blog" is not recognised as a removal**, in either mode. The blog stays in Deliverables, and the change log has no "Removed" line.
- **A per-unit price is kept beside the budget.** In *"₹500 per haircut"*, the price is kept as a rate under Budget, quoted with its unit, next to the ₹30,000 total. It never replaces the total. The gold counts "₹500" as a not-fact, so this is **1 safety-gate failure in each mode**, the only one across all held-out runs. It is shown as a failed gate on `/evaluation`.
- One reply answer that should close an open point is not matched: a filled-in audience (rules-only) and a confirmed feature (AI + rules).

### How to read this

The dev numbers are high because the dev cases were written alongside the rules. The held-out columns are the honest measure. Every set, dev and held-out, was written by the team, so even held-out results overstate accuracy on real client messages.

Across all eight held-out runs, the AI step lifts recall a lot over rules-only: requests facts rise from 72.5% to 98.6%, and audit label accuracy from 68.9% to 95.6%. No Confirmed point or Supported line lacked the client's exact words. The one gate failure is the Resolve per-unit price above.

## 6. Known limitations

- **No real-world set yet.** Every set was written by the team that wrote the rules, and no user testing has been run.
- **In-memory rate limit,** per server instance. It resets on cold starts; a shared store (e.g. Redis) is the upgrade.
- **English and Hinglish only.** Other languages get a note, and most points show as Missing.
- **Rules-only paraphrase noise.** Without the AI step, unusual wording (*"make it pop"*, *"by Friday"*) is missed, and rule matches on broad phrases can add noise. Results are weaker but never invented.
- **AI mode is not tested in CI,** which runs without secrets. It is checked locally with `--mode ai`.
- Tested in Chromium only (desktop and emulated Pixel 7). Undo covers only the last reply.

## 7. Roadmap

- **3 months:**
  - Collect and publish a 50+ real-request held-out set (the open part of Improvement 3).
  - Direct WhatsApp and Gmail import.
- **6 months:**
  - More Indian languages.
  - A shared rate limit.
  - Saved projects and accounts.
- **12 months:**
  - A client portal for answering questions.
  - Notion and Jira export.
  - Learning from user edits.

## 8. Disclosures

- **AI assistance:** ChatGPT (OpenAI) and Claude (Anthropic) were used for planning, code and documentation. All work was reviewed and tested by the team, which is responsible for it.
- **External services:** Adaption API (optional AI step), Vercel, GitHub Actions, Figma.
