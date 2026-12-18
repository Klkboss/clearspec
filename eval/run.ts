/**
 * Evaluation harness. Usage:
 *   npm run eval -- [--file eval/requests.json] [--mode rules|ai|both]
 *   rules (default) ignores .env.local; ai loads it (same env vars as the app).
 *   Results go to eval/results/<setname>-<mode>.md, and eval/results/summary.json (the /evaluation page) is rebuilt.
 *   eval/heldout.json is a frozen test set: never tune rules or prompts against it.
 *
 * Metrics
 *  - unsupported confirmed: Confirmed points whose quote is NOT the exact text at its offsets (must be 0)
 *  - confirm recall: share of expected facts found as Confirmed points
 *  - vague recall: share of expected vague phrases flagged Unclear
 *  - missing (strict) precision / recall: a Missing point on a dimension the request covers
 *    (any gold confirm/unclear entry sits on it) is a false positive
 *  - missing (lenient) F1: the Round 2 metric; false positive = Confirmed on an expected-Missing dimension
 *  - label clashes (all three harnesses): two points on the same dimension with different labels and identical quotes,
 *    or an Unclear point whose vague word / hedge / approximation sits on a Confirmed point's words
 *    (Confirmed "₹40,000" vs Unclear "around ₹40,000"; NOT "website" vs "Build a modern website").
 *    Must be 0 in rules mode; reported in AI mode.
 *  - bare AI doubts (requests and threads): AI Unclear points with no vague word, reference, hedge or approximation
 *    in their words that sit on a Confirmed point of the same dimension (the amber mark hides the fact). Must be 0.
 *
 * AI mode runs cases one at a time with a short pause; a case whose AI step hit a rate limit (429) is re-run
 * after the provider's Retry-After, up to 3 tries, so every case reaches the model ("full AI runs n/n").
 *
 * Brief Audit sets (cases with a "brief", e.g. eval/audit.json) get their own metrics; see runAudit.
 * Thread sets (cases with a "thread", e.g. eval/threads.json) too; see runThreads.
 * Resolve sets (cases with a "reply", e.g. eval/resolve.json) too; see runResolve.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { basename } from "node:path";
import { parseArgs } from "node:util";
import { analyze } from "../lib/analyze";
import { auditWithLlm, extractThreadWithLlm, extractWithLlm, llmConfigFromEnv } from "../lib/llm/extract";
import { auditBrief } from "../lib/audit";
import { analyzeInput } from "../lib/thread/analyze";
import { applyReply, logText } from "../lib/compose/resolve";
import { addMissing } from "../lib/compose/assemble";
import { composeBrief, fieldText } from "../lib/compose/brief";
import { APPROX, triggerOn } from "../lib/engine/rules";
import { hasMatch, phraseRegex } from "../lib/engine/patterns";
import { setTimeout as sleep } from "node:timers/promises";
import { writeSummary } from "./report";
import type { AnalysisResult, AuditLabel, Point } from "../lib/types";

/** A gold fact or vague phrase and the dimension it sits on. Plain strings are unlabelled. */
type Gold = string | { text: string; dimension: number };

interface Case {
  id: number;
  text: string;
  confirm: Gold[];
  unclear: Gold[];
  missing: number[];
  tests: string;
}

const { values: args } = parseArgs({
  options: { file: { type: "string", default: "eval/requests.json" }, mode: { type: "string", default: "rules" } },
});
if (!["rules", "ai", "both"].includes(args.mode!)) throw new Error(`--mode must be rules, ai or both (got "${args.mode}")`);
const setName = basename(args.file!, ".json");
const raw = JSON.parse(readFileSync(args.file!, "utf8"));
const isAudit = Array.isArray(raw) && raw.length > 0 && "brief" in raw[0];
const isThreads = Array.isArray(raw) && raw.length > 0 && "thread" in raw[0];
const isResolve = Array.isArray(raw) && raw.length > 0 && "reply" in raw[0];
const cases: Case[] = isAudit || isThreads || isResolve ? [] : raw;
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
const goldText = (g: Gold) => (typeof g === "string" ? g : g.text);

// Strict Missing scoring needs each gold entry's dimension; never guess it.
const unlabelled = cases
  .map((c) => ({ id: c.id, entries: [...c.confirm, ...c.unclear].filter((g) => typeof g === "string" || !Number.isInteger(g.dimension)) }))
  .filter((c) => c.entries.length);
if (unlabelled.length) {
  console.error(`${args.file}: ${unlabelled.length} case(s) have gold confirm/unclear entries without a dimension id.`);
  console.error(`Label them as { "text": "...", "dimension": <1-12> } and re-run.\n`);
  for (const c of unlabelled) console.error(`  case ${c.id}: ${c.entries.map((g) => JSON.stringify(goldText(g))).join(", ")}`);
  process.exit(1);
}

async function main() {
  const runner = isAudit ? runAudit : isThreads ? runThreads : isResolve ? runResolve : run;
  if (args.mode !== "ai") await runner("rules");
  if (args.mode !== "rules") {
    if (existsSync(".env.local")) process.loadEnvFile(".env.local");
    const cfg = llmConfigFromEnv();
    if (!cfg) throw new Error("--mode ai needs an AI model configured (see .env.example).");
    await runner("ai", cfg);
  }
}

type Cfg = NonNullable<ReturnType<typeof llmConfigFromEnv>>;

/** Points with a clashing partner: same dimension, different label, and identical quotes or the Unclear point's trigger on the Confirmed words. */
function labelClashes(points: Point[]): Point[] {
  const q = points.filter((p) => p.quote && p.label !== "missing");
  const same = (a: Point, b: Point) => a.quote!.start === b.quote!.start && a.quote!.end === b.quote!.end;
  const on = (u: Point, c: Point) => u.label === "unclear" && c.label === "confirmed" && triggerOn(u.quote!, c.quote!);
  return q.filter((a) => q.some((b) => b.dimension === a.dimension && b.label !== a.label && (same(a, b) || on(a, b) || on(b, a))));
}

const APPROX_WORD_RE = phraseRegex(APPROX);
/** AI Unclear points whose words hold no trigger, over a Confirmed point on the same dimension. */
function bareDoubts(points: Point[]): Point[] {
  const conf = points.filter((p) => p.label === "confirmed" && p.quote);
  return points.filter(
    (u) =>
      u.source === "llm" && u.label === "unclear" && u.quote && !u.conflictWith && !u.agreedIn &&
      !triggerOn(u.quote, u.quote) && !hasMatch(APPROX_WORD_RE, u.quote.text) &&
      conf.some((c) => c.dimension === u.dimension && c.quote!.start < u.quote!.end && u.quote!.start < c.quote!.end),
  );
}
const bareText = (ps: Point[]) => ps.map((p) => `bare doubt: d${p.dimension} “${p.quote!.text}”`);
const bareRow = (n: number) => `| AI doubts without vague words over a Confirmed fact (same dimension) | ${n} | 0 |`;

// Rate limits: the last 429 seen by a guarded AI call, and the case-level retry around it.
let rateLimitedMs: number | undefined;
const guard =
  <A extends unknown[], T>(f: (...a: A) => Promise<T>) =>
  async (...a: A): Promise<T> => {
    try {
      return await f(...a);
    } catch (e) {
      const { status, retryAfterMs } = e as { status?: number; retryAfterMs?: number };
      if (status === 429) rateLimitedMs = retryAfterMs ?? 10_000;
      throw e;
    }
  };
async function runCase<R extends { mode: string }>(cfg: Cfg | undefined, go: () => Promise<R>): Promise<R> {
  for (let attempt = 1; ; attempt++) {
    rateLimitedMs = undefined;
    const r = await go();
    if (!cfg) return r;
    await sleep(1000); // a short pause between AI calls
    if (r.mode === "full" || rateLimitedMs === undefined || attempt >= 3) return r;
    console.error(`  rate limited; retrying in ${Math.ceil(rateLimitedMs / 1000)} s (try ${attempt + 1}/3)`);
    await sleep(Math.min(rateLimitedMs, 60_000));
  }
}
const clashText = (ps: Point[]) => ps.map((p) => `clash: d${p.dimension} ${p.label} “${p.quote!.text}”`);
const clashRow = (n: number) => `| Label clashes, same dimension: identical quotes, or the Unclear trigger word on the Confirmed quote | ${n} | 0 |`;

const pct = (a: number, b: number) => `${((100 * a) / Math.max(1, b)).toFixed(1)}%`;
function timing(times: number[]) {
  const sorted = [...times].sort((a, b) => a - b);
  return { mean: times.reduce((a, b) => a + b, 0) / times.length, p95: sorted[Math.ceil(0.95 * sorted.length) - 1], max: sorted.at(-1)! };
}
function save(mode: string, summary: string) {
  console.log(summary);
  mkdirSync(new URL("./results/", import.meta.url), { recursive: true });
  writeFileSync(new URL(`./results/${setName}-${mode}.md`, import.meta.url), summary);
  writeSummary(); // keep the /evaluation page data in step with the results files
}
const modeLine = (cfg: Cfg | undefined, full: number, n: number) =>
  cfg ? `AI + rules (${cfg.model}${cfg.reasoningEffort ? `, reasoning_effort=${cfg.reasoningEffort}` : ""}), full AI runs ${full}/${n}` : "rules-only";

async function run(mode: "rules" | "ai", cfg?: Cfg) {
  let unsupported = 0, clashes = 0, bare = 0;
  let confirmHit = 0, confirmTotal = 0;
  let vagueHit = 0, vagueTotal = 0;
  let tp = 0, fp = 0, fn = 0, strictFp = 0;
  const times: number[] = [];
  let fullModeRuns = 0;
  const rows: string[] = [];

  for (const c of cases) {
    const r = await runCase(cfg, () => analyze(c.text, cfg ? { propose: guard((t) => extractWithLlm(cfg, t)) } : {}));
    times.push(r.elapsedMs);
    if (r.mode === "full") fullModeRuns++;

    const confirmed = r.points.filter((p) => p.label === "confirmed");
    for (const p of confirmed) if (!p.quote || r.original.slice(p.quote.start, p.quote.end) !== p.quote.text) unsupported++;

    const confirmedQuotes = confirmed.map((p) => norm(p.quote?.text ?? ""));
    const clash = labelClashes(r.points);
    clashes += clash.length;
    const doubts = bareDoubts(r.points);
    bare += doubts.length;
    const misses: string[] = [...clashText(clash), ...bareText(doubts)];
    for (const f of c.confirm.map(goldText)) {
      confirmTotal++;
      if (confirmedQuotes.some((q) => q.includes(norm(f)) || norm(f).includes(q) && q.length > 2)) confirmHit++;
      else misses.push(`confirm:${f}`);
    }

    const unclearQuotes = r.points.filter((p) => p.label === "unclear").map((p) => norm(p.quote?.text ?? ""));
    for (const v of c.unclear.map(goldText)) {
      vagueTotal++;
      if (unclearQuotes.some((q) => q.includes(norm(v)) || norm(v).includes(q) && q.length > 2)) vagueHit++;
      else misses.push(`unclear:${v}`);
    }

    const predictedMissing = new Set(r.points.filter((p) => p.label === "missing").map((p) => p.dimension as number));
    for (const d of c.missing) {
      if (predictedMissing.has(d)) tp++;
      else {
        fn++;
        misses.push(`missing:d${d}`);
      }
    }
    // Lenient (Round 2) false positive: a dimension we expect Missing was instead marked Confirmed.
    for (const p of confirmed) if (c.missing.includes(p.dimension)) fp++;
    // Strict false positive: Missing on a dimension the request covers.
    const covered = new Set([...c.confirm, ...c.unclear].map((g) => (g as { dimension: number }).dimension));
    for (const d of predictedMissing)
      if (covered.has(d)) {
        strictFp++;
        misses.push(`missing-fp:d${d}`);
      }

    rows.push(`| ${c.id} | ${c.tests} | ${r.mode} | ${r.readiness}/12 | ${misses.length ? misses.join(", ") : "all passed"} |`);
  }

  const precision = tp / Math.max(1, tp + fp);
  const recall = tp / Math.max(1, tp + fn);
  const f1 = (2 * precision * recall) / Math.max(1e-9, precision + recall);
  const strictPrecision = tp / Math.max(1, tp + strictFp);
  const { mean, p95, max } = timing(times);

  const summary = [
    `# ClearSpec evaluation`,
    ``,
    `Run: ${new Date().toISOString()} · set: ${setName} (${cases.length} requests) · mode: ${modeLine(cfg, fullModeRuns, cases.length)}`,
    ``,
    `| Metric | Result | Target |`,
    `| --- | --- | --- |`,
    `| Unsupported Confirmed points | ${unsupported} | 0 |`,
    clashRow(clashes),
    bareRow(bare),
    `| Expected facts found as Confirmed | ${pct(confirmHit, confirmTotal)} (${confirmHit}/${confirmTotal}) | ≥ 90% |`,
    `| Vague-term recall | ${pct(vagueHit, vagueTotal)} (${vagueHit}/${vagueTotal}) | ≥ 95% |`,
    `| Missing precision (strict: Missing on a covered dimension is a false positive) | ${strictPrecision.toFixed(2)} (${tp}/${tp + strictFp}) | — |`,
    `| Missing recall | ${recall.toFixed(2)} (${tp}/${tp + fn}) | — |`,
    `| Missing F1, lenient (Round 2 metric) | ${f1.toFixed(2)} | F1 ≥ 0.85 |`,
    `| Analysis time, mean / p95 / max | ${mean.toFixed(0)} / ${p95} / ${max} ms | p95 < 8 s |`,
    ``,
    `| # | Case | Mode | Readiness | Misses |`,
    `| --- | --- | --- | --- | --- |`,
    ...rows,
    ``,
  ].join("\n");

  save(mode, summary);

  // CI gate: the firewall invariant and the quality targets.
  const failed = [
    unsupported > 0 && "unsupported Confirmed points",
    mode === "rules" && clashes > 0 && "label clashes",
    bare > 0 && "AI doubts without vague words",
    confirmHit / confirmTotal < 0.9 && "confirm recall < 90%",
    vagueHit / vagueTotal < 0.95 && "vague recall < 95%",
    f1 < 0.85 && "missing F1 < 0.85",
    p95 > 8000 && "p95 > 8 s",
  ].filter(Boolean);
  if (failed.length) {
    console.error(`Eval targets missed: ${failed.join(", ")}`);
    process.exitCode = 1;
  }
}

/**
 * Brief Audit metrics. Each gold line is found by a substring of the brief; gold labels were written before the first run.
 *  - unverified: Supported/Contradicted lines (any line, gold or not) without a quote that is the exact request text at its offsets (must be 0)
 *  - false Supported: gold Assumed/Contradicted lines marked Supported (must be 0): the failure that matters
 *  - catch rate: gold Assumed/Contradicted lines marked Assumed or Contradicted
 *  - evidence: correctly labelled Supported/Contradicted lines whose quotes overlap the gold evidence in the request
 */
interface AuditCase {
  id: number;
  tests: string;
  request: string;
  brief: string;
  items: { match: string; label: AuditLabel; evidence?: string }[];
}

async function runAudit(mode: "rules" | "ai", cfg?: Cfg) {
  const set: AuditCase[] = raw;
  const LABELS = ["supported", "assumed", "contradicted", "none"] as const;
  const confusion = Object.fromEntries(LABELS.slice(0, 3).map((g) => [g, Object.fromEntries(LABELS.map((p) => [p, 0]))])) as Record<AuditLabel, Record<string, number>>;
  let clashes = 0, unverified = 0, falseSupported = 0, caught = 0, toCatch = 0, contraHit = 0, contraTotal = 0, supHit = 0, supTotal = 0, evOk = 0, evTotal = 0, correct = 0, total = 0;
  const times: number[] = [];
  let fullModeRuns = 0;
  const rows: string[] = [];

  for (const c of set) {
    const r = await runCase(cfg, () => auditBrief(c.request, c.brief, cfg ? { propose: guard((q, lines) => auditWithLlm(cfg, q, lines)) } : {}));
    times.push(r.elapsedMs);
    if (r.mode === "full") fullModeRuns++;
    for (const it of r.items)
      if ((it.label === "supported" || it.label === "contradicted") && (!it.quotes.length || it.quotes.some((q) => r.request.slice(q.start, q.end) !== q.text))) unverified++;

    // The audit reads the request with the rules-only analysis (also in AI mode); its points must not clash either.
    const clash = labelClashes((await analyze(c.request)).points);
    clashes += clash.length;
    const misses: string[] = clashText(clash);
    for (const g of c.items) {
      const ms = c.brief.indexOf(g.match);
      if (ms < 0) throw new Error(`case ${c.id}: "${g.match}" is not in the brief`);
      const it = r.items.find((i) => i.start < ms + g.match.length && ms < i.end);
      const pred = it?.label ?? "none";
      confusion[g.label][pred]++;
      total++;
      if (pred === g.label) correct++;
      else misses.push(`“${g.match}” ${g.label}→${pred}`);
      if (g.label === "supported") {
        supTotal++;
        if (pred === "supported") supHit++;
      } else {
        toCatch++;
        if (pred === "assumed" || pred === "contradicted") caught++;
        if (pred === "supported") falseSupported++;
        if (g.label === "contradicted") {
          contraTotal++;
          if (pred === "contradicted") contraHit++;
        }
      }
      if (g.evidence && pred === g.label) {
        evTotal++;
        const es = c.request.indexOf(g.evidence);
        if (it!.quotes.some((q) => q.start < es + g.evidence!.length && es < q.end)) evOk++;
        else misses.push(`“${g.match}” evidence`);
      }
    }
    if (cfg && r.mode !== "full") misses.push(`AI fallback: ${r.fallbackReason}`);
    const n = r.counts;
    rows.push(`| ${c.id} | ${c.tests} | ${r.mode} | ${n.supported} / ${n.assumed} / ${n.contradicted} | ${misses.length ? misses.join(", ") : "all passed"} |`);
  }

  const { mean, p95, max } = timing(times);
  const summary = [
    `# ClearSpec brief audit evaluation`,
    ``,
    `Run: ${new Date().toISOString()} · set: ${setName} (${set.length} request + brief pairs, ${total} labelled lines) · mode: ${modeLine(cfg, fullModeRuns, set.length)}`,
    ``,
    `| Metric | Result | Target |`,
    `| --- | --- | --- |`,
    `| Supported/Contradicted lines without a verified request quote | ${unverified} | 0 |`,
    `| Request analysis label clashes, same dimension: identical quotes, or the Unclear trigger word on the Confirmed quote | ${clashes} | 0 |`,
    `| False Supported (gold Assumed/Contradicted marked Supported) | ${falseSupported} | 0 |`,
    `| Assumption catch rate (gold Assumed/Contradicted marked Assumed or Contradicted) | ${pct(caught, toCatch)} (${caught}/${toCatch}) | ≥ 95% |`,
    `| Contradiction recall | ${pct(contraHit, contraTotal)} (${contraHit}/${contraTotal}) | — |`,
    `| Supported recall | ${pct(supHit, supTotal)} (${supHit}/${supTotal}) | — |`,
    `| Evidence overlaps the gold quote (correct Supported/Contradicted lines) | ${pct(evOk, evTotal)} (${evOk}/${evTotal}) | — |`,
    `| Label accuracy | ${pct(correct, total)} (${correct}/${total}) | — |`,
    `| Audit time, mean / p95 / max | ${mean.toFixed(0)} / ${p95} / ${max} ms | p95 < 15 s |`,
    ``,
    `| Gold ↓ · predicted → | Supported | Assumed | Contradicted | Not labelled |`,
    `| --- | --- | --- | --- | --- |`,
    ...(["supported", "assumed", "contradicted"] as AuditLabel[]).map((g) => `| ${g} | ${LABELS.map((p) => confusion[g][p]).join(" | ")} |`),
    ``,
    `| # | Case | Mode | S / A / C | Misses |`,
    `| --- | --- | --- | --- | --- |`,
    ...rows,
    ``,
  ].join("\n");
  save(mode, summary);

  const failed = [
    unverified > 0 && "unverified Supported/Contradicted lines",
    mode === "rules" && clashes > 0 && "label clashes",
    falseSupported > 0 && "false Supported lines",
    caught / toCatch < 0.95 && "catch rate < 95%",
    p95 > 15000 && "p95 > 15 s",
  ].filter(Boolean);
  if (failed.length) {
    console.error(`Eval targets missed: ${failed.join(", ")}`);
    process.exitCode = 1;
  }
}

/**
 * Thread metrics. Gold labels (eval/threads.json) were written and committed before any thread code existed.
 * A gold fact is located by its exact words (word-bounded) inside its gold message; a point "covers" it when the
 * point's quote overlaps those words. Gated (must hold): no unsupported Confirmed point, no provider facts,
 * every split right, every found fact attributed to its message, no false supersession. Recall-style numbers are reported.
 *  - provenance: found facts with a covering point in the gold message, quote exact at its thread offsets and inside the message
 *  - status: found facts whose covering point has the gold label (and the gold link: supersededBy / conflictWith / agreedIn)
 *  - false supersession: a Superseded point that covers no gold superseded fact
 *  - provider leak: a point from a message that is not the client's, other than an acknowledged proposal
 */
interface ThreadCase {
  id: number;
  tests: string;
  thread: string;
  toggle?: boolean;
  client: string | null;
  messages: { sender: string | null; time: string | null }[];
  facts: { text: string; dimension: number; message: number; status: "confirmed" | "unclear" | "superseded"; supersededBy?: string; conflictWith?: string; agreedIn?: number }[];
  notFacts: { text: string; message: number }[];
}

async function runThreads(mode: "rules" | "ai", cfg?: Cfg) {
  const set: ThreadCase[] = raw;
  let clashes = 0, bare = 0, unsupported = 0, leaks = 0, splitOk = 0, factTotal = 0, found = 0, provOk = 0, statusOk = 0;
  let supTotal = 0, supOk = 0, supPred = 0, falseSup = 0, hedgeTotal = 0, hedgeOk = 0, agreeTotal = 0, agreeOk = 0, notFactHits = 0;
  const times: number[] = [];
  let fullModeRuns = 0;
  const rows: string[] = [];

  for (const c of set) {
    const r: AnalysisResult = await runCase(cfg, () =>
      analyzeInput(c.thread, { plain: c.toggle, client: c.client }, cfg ? { proposeThread: guard((m) => extractThreadWithLlm(cfg, m)) } : {}),
    );
    times.push(r.elapsedMs);
    if (r.mode === "full") fullModeRuns++;
    const clash = labelClashes(r.points);
    clashes += clash.length;
    const doubts = bareDoubts(r.points);
    bare += doubts.length;
    const misses: string[] = [...clashText(clash), ...bareText(doubts)];
    const msgs = r.thread?.messages ?? [];
    const pts = r.points.filter((p) => p.label !== "missing" && p.quote);

    const split = msgs.map((m) => ({ sender: m.sender, time: m.time }));
    if (JSON.stringify(split) === JSON.stringify(c.messages)) splitOk++;
    else misses.push(`split: ${msgs.length}/${c.messages.length} messages`);

    for (const p of r.points.filter((p) => p.label === "confirmed"))
      if (!p.quote || r.original.slice(p.quote.start, p.quote.end) !== p.quote.text) unsupported++;
    for (const p of pts) if (!msgs[p.message! - 1]?.fromClient && !p.agreedIn) leaks++;

    // Word-bounded occurrences of a gold text, optionally only inside one message.
    const spans = (text: string, n?: number) => {
      const esc = text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`(?<![\\p{L}\\p{N}])${esc}(?![\\p{L}\\p{N}])`, "gu");
      const m = n ? msgs[n - 1] : undefined;
      return [...c.thread.matchAll(re)].map((x) => ({ start: x.index!, end: x.index! + text.length })).filter((s) => !m || (s.start >= m.start && s.end <= m.end));
    };
    const covers = (p: Point, ss: { start: number; end: number }[]) => ss.some((s) => p.quote!.start < s.end && s.start < p.quote!.end);
    const goldSpan = (text: string) => spans(text, c.facts.find((f) => f.text === text)?.message);

    for (const f of c.facts) {
      factTotal++;
      const inMsg = pts.filter((p) => covers(p, spans(f.text, f.message)));
      if (!pts.some((p) => covers(p, spans(f.text)))) {
        misses.push(`not found: “${f.text}”`);
      } else {
        found++;
        const m = msgs[f.message - 1];
        const exact = inMsg.filter((p) => p.message === f.message && r.original.slice(p.quote!.start, p.quote!.end) === p.quote!.text && m && p.quote!.start >= m.start && p.quote!.end <= m.end);
        if (exact.length) provOk++;
        else misses.push(`wrong message: “${f.text}”`);
        const byId = (id?: string) => pts.find((q) => q.id === id);
        const linkedTo = (id: string | undefined, gold: string) => !!byId(id) && covers(byId(id)!, goldSpan(gold));
        const linked = (p: Point) =>
          p.label === f.status &&
          (f.supersededBy ? linkedTo(p.supersededBy, f.supersededBy) : f.conflictWith ? linkedTo(p.conflictWith, f.conflictWith) : f.agreedIn ? p.agreedIn === f.agreedIn : true);
        const ok = exact.some(linked);
        if (ok) statusOk++;
        else misses.push(`“${f.text}” ${f.status}→${[...new Set(inMsg.map((p) => p.label))].join("/") || "none"}`);
        if (f.status === "superseded" && ok) supOk++;
        if (f.conflictWith && ok) hedgeOk++;
        if (f.agreedIn && ok) agreeOk++;
      }
      if (f.status === "superseded") supTotal++;
      if (f.conflictWith) hedgeTotal++;
      if (f.agreedIn) agreeTotal++;
    }
    const goldSup = c.facts.filter((f) => f.status === "superseded").map((f) => spans(f.text, f.message));
    for (const p of pts.filter((p) => p.label === "superseded")) {
      supPred++;
      if (!goldSup.some((ss) => covers(p, ss))) {
        falseSup++;
        misses.push(`false superseded: “${p.quote!.text}”`);
      }
    }
    for (const x of c.notFacts) if (pts.some((p) => !p.agreedIn && covers(p, spans(x.text, x.message)))) notFactHits++;
    if (cfg && r.mode !== "full") misses.push(`AI fallback: ${r.fallbackReason}`);
    rows.push(`| ${c.id} | ${c.tests} | ${r.mode} | ${msgs.length} | ${misses.length ? misses.join(", ") : "all passed"} |`);
  }

  const { mean, p95, max } = timing(times);
  const summary = [
    `# ClearSpec thread evaluation`,
    ``,
    `Run: ${new Date().toISOString()} · set: ${setName} (${set.length} threads, ${factTotal} gold facts) · mode: ${modeLine(cfg, fullModeRuns, set.length)}`,
    ``,
    `| Metric | Result | Target |`,
    `| --- | --- | --- |`,
    `| Unsupported Confirmed points | ${unsupported} | 0 |`,
    clashRow(clashes),
    bareRow(bare),
    `| Facts from provider messages that the client did not acknowledge | ${leaks} (gold “not facts” hit: ${notFactHits}) | 0 |`,
    `| Threads split correctly (message count, senders, times) | ${pct(splitOk, set.length)} (${splitOk}/${set.length}) | 100% |`,
    `| Provenance: found facts attributed to the right message, exact offsets | ${pct(provOk, found)} (${provOk}/${found}) | 100% |`,
    `| False supersessions (Superseded on a fact the client did not replace) | ${falseSup} of ${supPred} | 0 |`,
    `| Supersession recall (gold superseded facts marked Superseded, linked to the newer fact) | ${pct(supOk, supTotal)} (${supOk}/${supTotal}) | — |`,
    `| Hedge recall (earlier value Unclear, linked to the later hedge) | ${pct(hedgeOk, hedgeTotal)} (${hedgeOk}/${hedgeTotal}) | — |`,
    `| Acknowledged proposals found as Unclear, agreed in the right message | ${pct(agreeOk, agreeTotal)} (${agreeOk}/${agreeTotal}) | — |`,
    `| Gold facts found (any label) | ${pct(found, factTotal)} (${found}/${factTotal}) | — |`,
    `| Status accuracy (gold label and link) | ${pct(statusOk, factTotal)} (${statusOk}/${factTotal}) | — |`,
    `| Thread analysis time, mean / p95 / max | ${mean.toFixed(0)} / ${p95} / ${max} ms | p95 < 20 s |`,
    ``,
    `| # | Case | Mode | Messages | Misses |`,
    `| --- | --- | --- | --- | --- |`,
    ...rows,
    ``,
  ].join("\n");
  save(mode, summary);

  const failed = [
    unsupported > 0 && "unsupported Confirmed points",
    mode === "rules" && clashes > 0 && "label clashes",
    bare > 0 && "AI doubts without vague words",
    leaks > 0 && "provider facts",
    splitOk < set.length && "split errors",
    provOk < found && "provenance errors",
    falseSup > 0 && "false supersessions",
    p95 > 20000 && "p95 > 20 s",
  ].filter(Boolean);
  if (failed.length) {
    console.error(`Eval targets missed: ${failed.join(", ")}`);
    process.exitCode = 1;
  }
}

/**
 * Resolve metrics. Gold labels (eval/resolve.json) were written and committed before the Resolve changes.
 * Scoring rule: on a dimension that was Missing in the request, a reply fact counts as either "added" (a new point)
 * or "upgraded" (the Missing point filled), whichever the gold says: both put the same fact in the spec.
 * A "not fact" is a string (no Confirmed point anywhere may cover it) or { text, dimension } (checked on that dimension only).
 * `from` is words in the request (null: the dimension's Missing point), `to` words in the reply, located word-bounded;
 * a point covers them when its quote (request) or reply quote (reply) overlaps them.
 * Gated (must hold): every reply quote exact at its reply offsets; no gold "not fact" becomes a Confirmed fact; and no
 * EXISTING point (Confirmed or Unclear in the request) changes unless a gold effect names it: demoted, superseded, removed,
 * closed or any other label change. A NEW fact the reply adds (a new point, or a Missing dimension it fills) with a quote
 * exact in the reply but no gold effect is reported as an "extra fact", not a gate failure.
 * Recall-style numbers are reported.
 */
interface ResolveCase {
  id: number;
  tests: string;
  request: string;
  reply: string;
  expect: { kind: "changed" | "removed" | "upgraded" | "added" | "hedged" | "open"; dimension: number; from?: string | null; to?: string; log?: string }[];
  notFacts: (string | { text: string; dimension: number })[];
  spec: { dimension: number; has: string[]; not: string[] }[];
}

async function runResolve(mode: "rules" | "ai", cfg?: Cfg) {
  const set: ResolveCase[] = raw;
  const kinds = ["changed", "removed", "upgraded", "added", "hedged", "open"] as const;
  const total = Object.fromEntries(kinds.map((k) => [k, 0])) as Record<(typeof kinds)[number], number>;
  const ok = { ...total };
  let unsupported = 0, falseChanges = 0, falseSup = 0, notFactHits = 0, extraAdded = 0, specTotal = 0, specOk = 0, logTotal = 0, logOk = 0;
  const times: number[] = [];
  let fullModeRuns = 0;
  const rows: string[] = [];
  const spans = (text: string, phrase: string) => {
    const esc = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return [...text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${esc}(?![\\p{L}\\p{N}])`, "gu"))].map((m) => ({ start: m.index!, end: m.index! + phrase.length }));
  };
  const hits = (q: { start: number; end: number } | undefined, ss: { start: number; end: number }[]) => !!q && ss.some((s) => q.start < s.end && s.start < q.end);

  for (const c of set) {
    const both = await runCase(cfg, async () => {
      const req = await analyzeInput(c.request, {}, cfg ? { propose: guard((t) => extractWithLlm(cfg, t)) } : {});
      const rep = await analyze(c.reply, cfg ? { propose: guard((t) => extractWithLlm(cfg, t)) } : {});
      return { req, rep, mode: req.mode === "full" && rep.mode === "full" ? "full" : "rules-only" };
    });
    times.push(both.req.elapsedMs + both.rep.elapsedMs); // analysis only, not the pauses and retries between AI calls
    if (both.mode === "full") fullModeRuns++;
    const before = both.req.points;
    const out = applyReply(before, both.rep);
    const after = addMissing(out.points);
    const byId = (id?: string) => after.find((p) => p.id === id);
    const misses: string[] = [];
    const toSpans = (e: ResolveCase["expect"][number]) => (e.to ? spans(c.reply, e.to) : []);
    const fromIds = (e: ResolveCase["expect"][number]) =>
      e.from === null || e.from === undefined
        ? before.filter((p) => p.label === "missing" && p.dimension === e.dimension).map((p) => p.id)
        : before.filter((p) => p.dimension === e.dimension && hits(p.quote, spans(c.request, e.from!))).map((p) => p.id);

    for (const p of after) if (p.replyQuote && c.reply.slice(p.replyQuote.start, p.replyQuote.end) !== p.replyQuote.text) unsupported++;
    for (const e of out.log) if (c.reply.slice(e.replyQuote.start, e.replyQuote.end) !== e.replyQuote.text) unsupported++;

    const named = new Set<string>();
    const missingIds = (d: number) => before.filter((p) => p.label === "missing" && p.dimension === d).map((p) => p.id);
    for (const e of c.expect) {
      total[e.kind]++;
      const olds = fromIds(e);
      if (e.kind !== "added") olds.forEach((id) => named.add(id));
      // Missing in the request: "added" may fill the Missing point instead (see the scoring rule above).
      if (e.kind === "added") missingIds(e.dimension).forEach((id) => named.add(id));
      const newIn = (p?: Point, label = "confirmed") => !!p && p.dimension === e.dimension && p.label === label && hits(p.replyQuote, toSpans(e));
      const entry = (kind: string, id?: string) => out.log.find((l) => l.kind === kind && l.dimension === e.dimension && (!id || l.pointId === id));
      let pass = false;
      let line: string | undefined;
      const isAdded = after.some((p) => !before.some((b) => b.id === p.id) && newIn(p)) && !!entry("added");
      const filled = missingIds(e.dimension).map(byId).some((p) => newIn(p));
      if (e.kind === "changed") {
        const o = olds.map(byId).find((p) => p?.label === "superseded" && newIn(byId(p.supersededBy)));
        line = o && entry("changed", o.supersededBy) ? logText(entry("changed", o.supersededBy)!) : undefined;
        pass = !!o && !!entry("changed", o.supersededBy);
      } else if (e.kind === "removed") {
        const o = olds.map(byId).find((p) => p?.label === "superseded" && !p.supersededBy);
        line = o && entry("removed", o.id) ? logText(entry("removed", o.id)!) : undefined;
        pass = !!line;
      } else if (e.kind === "upgraded") pass = olds.map(byId).some((p) => newIn(p)) || (e.from == null && isAdded);
      else if (e.kind === "added") pass = isAdded || filled;
      else if (e.kind === "hedged") pass = olds.map(byId).some((p) => p?.label === "unclear" && newIn(byId(p.conflictWith), "unclear"));
      else pass = olds.some((id) => byId(id)?.label === before.find((b) => b.id === id)!.label && out.log.some((l) => l.kind === "open" && l.pointId === id && hits(l.replyQuote, toSpans(e))));
      if (pass) ok[e.kind]++;
      else misses.push(`${e.kind} d${e.dimension} “${e.from ?? "missing"}”${e.to ? ` → “${e.to}”` : ""}`);
      if (e.log) {
        logTotal++;
        if (line === e.log) logOk++;
        else misses.push(`log “${e.log}” got “${line ?? "none"}”`);
      }
    }
    const exact = (p: Point) => !!p.replyQuote && c.reply.slice(p.replyQuote.start, p.replyQuote.end) === p.replyQuote.text;
    for (const b of before) {
      const a = byId(b.id)!;
      if (a.label === b.label || named.has(b.id)) continue;
      // A Missing dimension filled from the reply is a new fact (see the gate rule above).
      if (b.label === "missing" && a.label === "confirmed" && exact(a)) {
        extraAdded++;
        misses.push(`extra fact: d${a.dimension} “${a.replyQuote!.text}” (fills Missing)`);
        continue;
      }
      falseChanges++;
      if (a.label === "superseded") falseSup++;
      misses.push(`false ${b.label}→${a.label}: d${b.dimension} “${b.quote?.text ?? "missing"}”`);
    }
    const goldNew = c.expect.filter((e) => e.to).map((e) => toSpans(e));
    for (const p of after.filter((p) => !before.some((b) => b.id === p.id)))
      if (!goldNew.some((ss) => hits(p.replyQuote, ss))) {
        extraAdded++;
        misses.push(`extra fact: d${p.dimension} “${p.replyQuote?.text}”`);
      }
    for (const x of c.notFacts) {
      const { text, dimension } = typeof x === "string" ? { text: x, dimension: undefined } : x;
      if (after.some((p) => p.label === "confirmed" && (dimension === undefined || p.dimension === dimension) && hits(p.replyQuote, spans(c.reply, text)))) {
        notFactHits++;
        misses.push(`not a fact: “${text}”${dimension ? ` (d${dimension})` : ""}`);
      }
    }
    const brief = composeBrief(after);
    for (const sp of c.spec) {
      specTotal++;
      const v = fieldText(brief.find((f) => f.dimension === sp.dimension)!).toLowerCase();
      const good = sp.has.every((h) => v.includes(h.toLowerCase())) && sp.not.every((h) => !v.includes(h.toLowerCase()));
      if (good) specOk++;
      else misses.push(`spec d${sp.dimension}: “${v}”`);
    }
    if (cfg && both.mode !== "full") misses.push(`AI fallback: ${both.req.fallbackReason ?? both.rep.fallbackReason}`);
    rows.push(`| ${c.id} | ${c.tests} | ${both.mode} | ${misses.length ? misses.join(", ") : "all passed"} |`);
  }

  const { mean, p95, max } = timing(times);
  const effects = kinds.reduce((a, k) => a + total[k], 0);
  const summary = [
    `# ClearSpec resolve evaluation`,
    ``,
    `Run: ${new Date().toISOString()} · set: ${setName} (${set.length} request + reply pairs, ${effects} gold effects) · mode: ${modeLine(cfg, fullModeRuns, set.length)}`,
    ``,
    `| Metric | Result | Target |`,
    `| --- | --- | --- |`,
    `| Reply quotes not exact at their reply offsets | ${unsupported} | 0 |`,
    `| Existing points changed with no gold effect naming them | ${falseChanges} (false supersessions: ${falseSup}) | 0 |`,
    `| Gold “not facts” in the reply made Confirmed | ${notFactHits} | 0 |`,
    ...kinds.map((k) => `| ${k[0].toUpperCase() + k.slice(1)} effects found | ${pct(ok[k], total[k])} (${ok[k]}/${total[k]}) | — |`),
    `| All gold effects found | ${pct(kinds.reduce((a, k) => a + ok[k], 0), effects)} (${kinds.reduce((a, k) => a + ok[k], 0)}/${effects}) | — |`,
    `| Change log lines as gold (“Changed: 4 pages → 6 pages”) | ${pct(logOk, logTotal)} (${logOk}/${logTotal}) | — |`,
    `| Spec fields as gold after the reply | ${pct(specOk, specTotal)} (${specOk}/${specTotal}) | — |`,
    `| Extra facts: new reply facts (or Missing dimensions filled) with exact quotes that no gold effect names | ${extraAdded} | — |`,
    `| Request + reply analysis time, mean / p95 / max | ${mean.toFixed(0)} / ${p95} / ${max} ms | p95 < 20 s |`,
    ``,
    `| # | Case | Mode | Misses |`,
    `| --- | --- | --- | --- |`,
    ...rows,
    ``,
  ].join("\n");
  save(mode, summary);

  const failed = [
    unsupported > 0 && "inexact reply quotes",
    falseChanges > 0 && "changes to existing points no gold effect names",
    notFactHits > 0 && "not-facts confirmed",
    p95 > 20000 && "p95 > 20 s",
  ].filter(Boolean);
  if (failed.length) {
    console.error(`Eval targets missed: ${failed.join(", ")}`);
    process.exitCode = 1;
  }
}

main();
