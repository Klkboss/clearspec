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
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { basename } from "node:path";
import { parseArgs } from "node:util";
import { analyze } from "../lib/analyze";
import { extractWithLlm, llmConfigFromEnv } from "../lib/llm/extract";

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
const cases: Case[] = JSON.parse(readFileSync(args.file!, "utf8"));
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
  if (args.mode !== "ai") await run("rules");
  if (args.mode !== "rules") {
    if (existsSync(".env.local")) process.loadEnvFile(".env.local");
    const cfg = llmConfigFromEnv();
    if (!cfg) throw new Error("--mode ai needs an AI model configured (see .env.example).");
    await run("ai", cfg);
  }
}

async function run(mode: "rules" | "ai", cfg?: NonNullable<ReturnType<typeof llmConfigFromEnv>>) {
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
  const sorted = [...times].sort((a, b) => a - b);
  const mean = times.reduce((a, b) => a + b, 0) / times.length;
  const p95 = sorted[Math.ceil(0.95 * sorted.length) - 1];
  const pct = (a: number, b: number) => `${((100 * a) / Math.max(1, b)).toFixed(1)}%`;

  const summary = [
    `# ClearSpec evaluation`,
    ``,
    `Run: ${new Date().toISOString()} · set: ${setName} (${cases.length} requests) · mode: ${cfg ? `AI + rules (${cfg.model}${cfg.reasoningEffort ? `, reasoning_effort=${cfg.reasoningEffort}` : ""}), full-mode runs ${fullModeRuns}/${cases.length}` : "rules-only"}`,
    ``,
    `| Metric | Result | Target |`,
    `| --- | --- | --- |`,
    `| Unsupported Confirmed points | ${unsupported} | 0 |`,
    `| Expected facts found as Confirmed | ${pct(confirmHit, confirmTotal)} (${confirmHit}/${confirmTotal}) | ≥ 90% |`,
    `| Vague-term recall | ${pct(vagueHit, vagueTotal)} (${vagueHit}/${vagueTotal}) | ≥ 95% |`,
    `| Missing precision (strict: Missing on a covered dimension is a false positive) | ${strictPrecision.toFixed(2)} (${tp}/${tp + strictFp}) | — |`,
    `| Missing recall | ${recall.toFixed(2)} (${tp}/${tp + fn}) | — |`,
    `| Missing F1, lenient (Round 2 metric) | ${f1.toFixed(2)} | F1 ≥ 0.85 |`,
    `| Analysis time, mean / p95 / max | ${mean.toFixed(0)} / ${p95} / ${sorted.at(-1)} ms | p95 < 8 s |`,
    ``,
    `| # | Case | Mode | Readiness | Misses |`,
    `| --- | --- | --- | --- | --- |`,
    ...rows,
    ``,
  ].join("\n");

  console.log(summary);
  mkdirSync(new URL("./results/", import.meta.url), { recursive: true });
  const file = new URL(`./results/${setName}-${mode}.md`, import.meta.url);
  writeFileSync(file, summary);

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

main();
