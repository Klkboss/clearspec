import type { DimensionId, Point, Question } from "../types";
import { DIM, DIMENSIONS } from "../dimensions";

const width = (p: Point) => p.quote!.end - p.quote!.start;
const overlaps = (a: Point, b: Point) =>
  !!a.quote && !!b.quote && a.quote.start < b.quote.end && b.quote.start < a.quote.end;

/**
 * Merges rule-based and LLM points.
 * - Same dimension + overlapping quote + same label: keep one (rules for Unclear, LLM for Confirmed: its claim reads better).
 *   A hedged value (`hedged`: ids markUncertain turned from Confirmed to Unclear) is never listed twice: the pair
 *   ("Hosting" + "Hosting, not sure yet") keeps the wider quote and the hedge reason.
 * - Same dimension + overlapping quote + different labels: Unclear wins. When in doubt, ask.
 *   Exception: a rules-Confirmed fact (exact words matched by code) is kept next to an LLM Unclear point;
 *   the dimension stays open, so the question is still asked.
 */
export function mergePoints(rules: Point[], llm: Point[], hedged = new Set<string>()): Point[] {
  const all = [...rules, ...llm];
  const drop = new Set<string>();
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      const a = all[i];
      const b = all[j];
      if (drop.has(a.id) || drop.has(b.id)) continue;
      if (a.dimension !== b.dimension || !overlaps(a, b)) continue;
      if (a.conflictWith || b.conflictWith) continue; // conflicts are always kept
      if (a.label === b.label) {
        const keepLlm = a.label === "confirmed";
        let loser = keepLlm ? (a.source === "llm" ? b : a) : a.source === "rules" ? b : a;
        const hedge = hedged.has(a.id) ? a : hedged.has(b.id) ? b : undefined;
        if (hedge && width(a) !== width(b)) loser = width(a) > width(b) ? b : a;
        const winner = loser === a ? b : a;
        if (hedge) winner.why = hedge.why;
        // Keep the deterministic vague-term question if the winner lacks one.
        if (!winner.question && loser.question) winner.question = loser.question;
        if (!winner.vagueTerm && loser.vagueTerm) winner.vagueTerm = loser.vagueTerm;
        drop.add(loser.id);
      } else {
        const confirmed = a.label === "confirmed" ? a : b;
        const unclear = confirmed === a ? b : a;
        // A fact the rules engine matched deterministically stays; the LLM's doubt is kept as its own open question.
        if (confirmed.source === "rules" && unclear.source === "llm") continue;
        drop.add(confirmed.id);
      }
    }
  }
  return all.filter((p) => !drop.has(p.id));
}

/** Adds one Missing point for every dimension that no Confirmed or Unclear point covers. */
export function addMissing(points: Point[]): Point[] {
  const covered = new Set(points.filter((p) => p.label !== "missing").map((p) => p.dimension));
  const missing: Point[] = DIMENSIONS.filter((d) => !covered.has(d.id)).map((d) => ({
    id: `m-${d.id}`,
    dimension: d.id,
    label: "missing",
    claim: `${d.name}: not stated`,
    why: d.missingWhy,
    question: d.missingQuestion,
    source: "rules",
    edited: false,
  }));
  return [...points.filter((p) => p.label !== "missing"), ...missing];
}

export function readiness(points: Point[]): number {
  return new Set(points.filter((p) => p.label === "confirmed").map((p) => p.dimension)).size;
}

/** A point that says two of the client's wishes contradict each other. */
export const isConflict = (p: Point) => p.conflictWith !== undefined || p.claim.startsWith("Conflicting");

export const MAX_QUESTIONS = 7;

/**
 * One question per dimension, ranked:
 * conflicts first, then P1 (blocks scope/estimate), P2 (cost/effort), P3 (preference);
 * within a priority, Unclear before Missing (the client already started answering it).
 */
export function rankQuestions(points: Point[], max = MAX_QUESTIONS): Question[] {
  const open = points.filter((p) => p.label === "unclear" || p.label === "missing");
  const byDim = new Map<DimensionId, Point[]>();
  for (const p of open) {
    if (!byDim.has(p.dimension)) byDim.set(p.dimension, []);
    byDim.get(p.dimension)!.push(p);
  }
  const confirmedDims = new Set(points.filter((p) => p.label === "confirmed").map((p) => p.dimension));

  const candidates = [...byDim.entries()].map(([dim, ps]) => {
    const conflict = ps.find(isConflict);
    const unclear = ps.find((p) => p.label === "unclear" && p.question) ?? ps.find((p) => p.label === "unclear");
    const lead = conflict ?? unclear ?? ps[0];
    const d = DIM[dim];
    let priority = conflict ? 1 : d.priority;
    // A Missing dimension that is partly answered elsewhere matters less.
    if (!conflict && lead.label === "missing" && confirmedDims.has(dim)) priority = Math.min(3, priority + 1) as 1 | 2 | 3;
    const text =
      lead.question ??
      (lead.label === "unclear" && lead.quote
        ? `About “${lead.quote.text}”: could you be more specific about the ${d.name.toLowerCase()}?`
        : d.missingQuestion);
    return {
      id: `q-${dim}`,
      priority: priority as 1 | 2 | 3,
      dimension: dim,
      text,
      pointIds: ps.map((p) => p.id),
      rank: (conflict ? 0 : lead.label === "unclear" ? 1 : 2),
    };
  });

  candidates.sort((a, b) => a.priority - b.priority || a.rank - b.rank || a.dimension - b.dimension);
  return candidates.slice(0, max).map(({ rank: _rank, ...q }) => q);
}
