/**
 * Evaluation harness. Usage:
 *   npm run eval      # rules-only (ignores .env.local)
 *   npm run eval:ai   # AI + rules: loads .env.local (same env vars as the app)
 *
 * Metrics
 *  - unsupported confirmed: Confirmed points whose quote is NOT the exact text at its offsets (must be 0)
 *  - confirm recall: share of expected facts found as Confirmed points
 *  - vague recall: share of expected vague phrases flagged Unclear
 *  - missing P/R/F1: expected Missing dimensions vs dimensions labelled Missing
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { analyze } from "../lib/analyze";
import { extractWithLlm, llmConfigFromEnv } from "../lib/llm/extract";

interface Case {
  id: number;
  text: string;
  confirm: string[];
  unclear: string[];
  missing: number[];
  tests: string;
}

if (process.argv.includes("--ai") && existsSync(".env.local")) process.loadEnvFile(".env.local");

const cases: Case[] = JSON.parse(readFileSync(new URL("./requests.json", import.meta.url), "utf8"));
const cfg = llmConfigFromEnv();
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

async function main() {
  let unsupported = 0;
  let confirmHit = 0, confirmTotal = 0;
  let vagueHit = 0, vagueTotal = 0;
  let tp = 0, fp = 0, fn = 0;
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
    for (const f of c.confirm) {
      confirmTotal++;
      if (confirmedQuotes.some((q) => q.includes(norm(f)) || norm(f).includes(q) && q.length > 2)) confirmHit++;
      else misses.push(`confirm:${f}`);
    }

    const unclearQuotes = r.points.filter((p) => p.label === "unclear").map((p) => norm(p.quote?.text ?? ""));
    for (const v of c.unclear) {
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
    // False positive: a dimension we expect Missing was instead marked Confirmed.
    for (const p of confirmed) if (c.missing.includes(p.dimension)) fp++;

    rows.push(`| ${c.id} | ${c.tests} | ${r.mode} | ${r.readiness}/12 | ${misses.length ? misses.join(", ") : "all passed"} |`);
  }

  const precision = tp / Math.max(1, tp + fp);
  const recall = tp / Math.max(1, tp + fn);
  const f1 = (2 * precision * recall) / Math.max(1e-9, precision + recall);
  const sorted = [...times].sort((a, b) => a - b);
  const mean = times.reduce((a, b) => a + b, 0) / times.length;
  const p95 = sorted[Math.ceil(0.95 * sorted.length) - 1];
  const pct = (a: number, b: number) => `${((100 * a) / Math.max(1, b)).toFixed(1)}%`;

  const summary = [
    `# BriefReady evaluation`,
    ``,
    `Run: ${new Date().toISOString()} · ${cases.length} requests · mode: ${cfg ? `AI + rules (${cfg.model}${cfg.reasoningEffort ? `, reasoning_effort=${cfg.reasoningEffort}` : ""}), full-mode runs ${fullModeRuns}/${cases.length}` : "rules-only"}`,
    ``,
    `| Metric | Result | Target |`,
    `| --- | --- | --- |`,
    `| Unsupported Confirmed points | ${unsupported} | 0 |`,
    `| Expected facts found as Confirmed | ${pct(confirmHit, confirmTotal)} (${confirmHit}/${confirmTotal}) | ≥ 90% |`,
    `| Vague-term recall | ${pct(vagueHit, vagueTotal)} (${vagueHit}/${vagueTotal}) | ≥ 95% |`,
    `| Missing-dimension precision / recall / F1 | ${precision.toFixed(2)} / ${recall.toFixed(2)} / ${f1.toFixed(2)} | F1 ≥ 0.85 |`,
    `| Analysis time, mean / p95 / max | ${mean.toFixed(0)} / ${p95} / ${sorted.at(-1)} ms | p95 < 8 s |`,
    ``,
    `| # | Case | Mode | Readiness | Misses |`,
    `| --- | --- | --- | --- | --- |`,
    ...rows,
    ``,
  ].join("\n");

  console.log(summary);
  mkdirSync(new URL("./results/", import.meta.url), { recursive: true });
  const file = new URL(`./results/${cfg ? "ai" : "rules"}-latest.md`, import.meta.url);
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
