/**
 * Evaluation harness. Usage:
 *   npm run eval -- [--file eval/requests.json] [--mode rules|ai|both]
 *   rules (default) ignores .env.local; ai loads it (same env vars as the app).
 *   Results go to eval/results/<setname>-<mode>.md.
 *   eval/heldout.json is a frozen test set: never tune rules or prompts against it.
 *
 * Metrics
 *  - unsupported confirmed: Confirmed points whose quote is NOT the exact text at its offsets (must be 0)
 *  - confirm recall: share of expected facts found as Confirmed points
 *  - vague recall: share of expected vague phrases flagged Unclear
 *  - missing (strict) precision / recall: a Missing point on a dimension the request covers
 *    (any gold confirm/unclear entry sits on it) is a false positive
 *  - missing (lenient) F1: the Round 2 metric; false positive = Confirmed on an expected-Missing dimension
 *
 * Brief Audit sets (cases with a "brief", e.g. eval/audit.json) get their own metrics; see runAudit.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { basename } from "node:path";
import { parseArgs } from "node:util";
import { analyze } from "../lib/analyze";
import { auditWithLlm, extractWithLlm, llmConfigFromEnv } from "../lib/llm/extract";
import { auditBrief } from "../lib/audit";
import type { AuditLabel } from "../lib/types";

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
const cases: Case[] = isAudit ? [] : raw;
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
  const runner = isAudit ? runAudit : run;
  if (args.mode !== "ai") await runner("rules");
  if (args.mode !== "rules") {
    if (existsSync(".env.local")) process.loadEnvFile(".env.local");
    const cfg = llmConfigFromEnv();
    if (!cfg) throw new Error("--mode ai needs an AI model configured (see .env.example).");
    await runner("ai", cfg);
  }
}

type Cfg = NonNullable<ReturnType<typeof llmConfigFromEnv>>;

const pct = (a: number, b: number) => `${((100 * a) / Math.max(1, b)).toFixed(1)}%`;
function timing(times: number[]) {
  const sorted = [...times].sort((a, b) => a - b);
  return { mean: times.reduce((a, b) => a + b, 0) / times.length, p95: sorted[Math.ceil(0.95 * sorted.length) - 1], max: sorted.at(-1)! };
}
function save(mode: string, summary: string) {
  console.log(summary);
  mkdirSync(new URL("./results/", import.meta.url), { recursive: true });
  writeFileSync(new URL(`./results/${setName}-${mode}.md`, import.meta.url), summary);
}
const modeLine = (cfg: Cfg | undefined, full: number, n: number) =>
  cfg ? `AI + rules (${cfg.model}${cfg.reasoningEffort ? `, reasoning_effort=${cfg.reasoningEffort}` : ""}), full-mode runs ${full}/${n}` : "rules-only";

async function run(mode: "rules" | "ai", cfg?: Cfg) {
  let unsupported = 0;
  let confirmHit = 0, confirmTotal = 0;
  let vagueHit = 0, vagueTotal = 0;
  let tp = 0, fp = 0, fn = 0, strictFp = 0;
  const times: number[] = [];
  let fullModeRuns = 0;
  const rows: string[] = [];

  for (const c of cases) {
    const r = await analyze(c.text, cfg ? { propose: (t) => extractWithLlm(cfg, t) } : {});
    times.push(r.elapsedMs);
    if (r.mode === "full") fullModeRuns++;

    const confirmed = r.points.filter((p) => p.label === "confirmed");
    for (const p of confirmed) if (!p.quote || r.original.slice(p.quote.start, p.quote.end) !== p.quote.text) unsupported++;

    const confirmedQuotes = confirmed.map((p) => norm(p.quote?.text ?? ""));
    const misses: string[] = [];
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
  let unverified = 0, falseSupported = 0, caught = 0, toCatch = 0, contraHit = 0, contraTotal = 0, supHit = 0, supTotal = 0, evOk = 0, evTotal = 0, correct = 0, total = 0;
  const times: number[] = [];
  let fullModeRuns = 0;
  const rows: string[] = [];

  for (const c of set) {
    const r = await auditBrief(c.request, c.brief, cfg ? { propose: (q, lines) => auditWithLlm(cfg, q, lines) } : {});
    times.push(r.elapsedMs);
    if (r.mode === "full") fullModeRuns++;
    for (const it of r.items)
      if ((it.label === "supported" || it.label === "contradicted") && (!it.quotes.length || it.quotes.some((q) => r.request.slice(q.start, q.end) !== q.text))) unverified++;

    const misses: string[] = [];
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
    falseSupported > 0 && "false Supported lines",
    caught / toCatch < 0.95 && "catch rate < 95%",
    p95 > 15000 && "p95 > 15 s",
  ].filter(Boolean);
  if (failed.length) {
    console.error(`Eval targets missed: ${failed.join(", ")}`);
    process.exitCode = 1;
  }
}

main();
