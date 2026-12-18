/**
 * Turns the committed eval results (eval/results/<set>-<rules|ai>.md) into eval/results/summary.json
 * for the /evaluation page. It only reads results files: it never runs a model or opens an eval set.
 *   npm run eval:report
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DIM } from "../lib/dimensions";
import type { DimensionId } from "../lib/types";

export interface Metric {
  name: string;
  result: string;
  target: string;
}
export interface CaseMisses {
  id: string;
  name: string;
  misses: string[];
}
export interface SetResult {
  /** "2026-12-17T08:35:29.467Z" */
  run: string;
  /** "30 requests" */
  size: string;
  /** "rules-only" or "AI + rules (model), full AI runs 30/30" */
  mode: string;
  metrics: Metric[];
  /** Only the cases that missed something. */
  cases: CaseMisses[];
  total: number;
}

const dim = (n: string) => DIM[Number(n) as DimensionId]?.name ?? `dimension ${n}`;

/** One miss code from the results table in plain words ("missing-fp:d3" → "Features … flagged Missing, though the client covered it"). */
export function plainMiss(m: string): string {
  return m
    .replace(/^confirm:(.+)$/, "not found as Confirmed: “$1”")
    .replace(/^unclear:(.+)$/, "not flagged as Unclear: “$1”")
    .replace(/^missing:d(\d+)$/, (_, n) => `${dim(n)}: not flagged as Missing`)
    .replace(/^missing-fp:d(\d+)$/, (_, n) => `${dim(n)}: flagged as Missing, though the client covered it`)
    .replace(/^(changed|removed|upgraded|added|hedged|open) d(\d+) (.+)$/, (_, k, n, rest) => `${dim(n)}: expected “${k}” effect not found (${rest})`)
    .replace(/^log “(.+)” got “(.+)”$/, "change log: expected “$1”, got “$2”")
    .replace(/^spec d(\d+): (.+)$/, (_, n, v) => `${dim(n)} in the spec ended as ${v}`)
    .replace(/^extra fact: d(\d+) (.+)$/, (_, n, v) => `${dim(n)}: extra fact ${v} that no gold label names`)
    .replace(/^false (\w+)→(\w+): d(\d+) (.+)$/, (_, a, b, n, v) => `${dim(n)}: ${v} wrongly changed from ${a} to ${b}`)
    .replace(/\b(supported|assumed|contradicted|unclear|confirmed)→(\w+)/, "expected $1, got $2")
    .replace(/\bd(\d+)\b/g, (_, n) => dim(n));
}

const cells = (line: string) => line.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
// Misses are joined with ", " but a quoted value can hold a comma ("“Excel files, refreshed weekly” supported→assumed").
const splitMisses = (s: string) => s.split(/, (?=(?:[^“”]*“[^“”]*”)*[^“”]*$)/);

export function parseResults(md: string): SetResult {
  const head = md.match(/^Run: (\S+) · (?:set: \S+ )?\(?([^)·]+?)\)? · mode: (.+)$/m);
  if (!head) throw new Error("results file has no Run line");
  const tables: string[][][] = [];
  let current: string[][] | null = null;
  for (const line of md.split("\n")) {
    if (!line.startsWith("|")) {
      current = null;
      continue;
    }
    if (/^\|\s*-/.test(line)) continue;
    if (!current) tables.push((current = []));
    current.push(cells(line));
  }
  const metricTable = tables.find((t) => t[0][0] === "Metric");
  const caseTable = tables.find((t) => t[0][0] === "#");
  if (!metricTable || !caseTable) throw new Error("results file lacks the metric or case table");
  const rows = caseTable.slice(1);
  return {
    run: head[1],
    size: head[2].trim(),
    mode: head[3].trim(),
    metrics: metricTable.slice(1).map(([name, result, target]) => ({ name, result, target })),
    cases: rows
      .filter((r) => r.at(-1) !== "all passed")
      .map((r) => ({ id: r[0], name: r[1], misses: splitMisses(r.at(-1)!).map(plainMiss) })),
    total: rows.length,
  };
}

const RESULTS = fileURLToPath(new URL("./results/", import.meta.url));

export function buildSummary(dir = RESULTS): Record<string, SetResult> {
  const sets: Record<string, SetResult> = {};
  for (const f of readdirSync(dir).sort()) {
    const m = f.match(/^(.+)-(rules|ai)\.md$/);
    if (m) sets[`${m[1]}-${m[2]}`] = parseResults(readFileSync(resolve(dir, f), "utf8"));
  }
  return sets;
}

export const summaryText = (dir = RESULTS) => JSON.stringify({ sets: buildSummary(dir) }, null, 2) + "\n";
export const writeSummary = (dir = RESULTS) => writeFileSync(resolve(dir, "summary.json"), summaryText(dir));

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  writeSummary();
  console.log(`Wrote ${resolve(RESULTS, "summary.json")}`);
}
