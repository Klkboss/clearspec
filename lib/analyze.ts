import type { AnalysisResult } from "./types";
import { runRules, resetIds, markUncertain, partsAsDeliverables } from "./engine/rules";
import { applyLabelRules, dropBareDoubts, resetLabelIds, type CandidatePoint } from "./verify/labels";
import { addMissing, mergePoints, rankQuestions, readiness } from "./compose/assemble";
import { trimQuote } from "./verify/verify";

export const MAX_INPUT = 4000;

export interface AnalyzeOptions {
  /** Returns LLM proposals. Omit for rules-only analysis. */
  propose?: (text: string) => Promise<CandidatePoint[]>;
}

/**
 * Stage A: propose (rules + optional LLM)  →  Stage B: verify & label  →  Stage C: compose.
 * Pure apart from the optional `propose` call, so the API route, the browser fallback
 * and the evaluation script all run exactly the same pipeline.
 */
export async function analyze(input: string, opts: AnalyzeOptions = {}): Promise<AnalysisResult> {
  const t0 = Date.now();
  const original = input.slice(0, MAX_INPUT);
  resetIds();
  resetLabelIds();

  const rulePoints = runRules(original);

  let mode: AnalysisResult["mode"] = "rules-only";
  let fallbackReason: string | undefined = opts.propose ? undefined : "No AI model configured.";
  let llmPoints: AnalysisResult["points"] = [];
  let discarded: AnalysisResult["discarded"] = [];

  if (opts.propose) {
    try {
      const candidates = await opts.propose(original);
      const labelled = applyLabelRules(original, candidates);
      llmPoints = labelled.points;
      discarded = labelled.discarded;
      mode = "full";
    } catch (e) {
      fallbackReason = `AI step skipped: ${(e as Error).message.slice(0, 120)}. Showing the rules-only analysis (still fully verified).`;
    }
  }

  // Hedges are read before the merge, so a hedged value and the AI's overlapping doubt become one Unclear point.
  // Rules and AI alike: "maybe a blog" in an online-store request is a deliverable, so both readings land on one dimension.
  const proposed = partsAsDeliverables([...rulePoints, ...llmPoints], original);
  const marked = markUncertain(original, proposed);
  const hedged = new Set(marked.filter((p, i) => p.label !== proposed[i].label).map((p) => p.id));
  const bare = dropBareDoubts(original, marked);
  discarded = [...discarded, ...bare.discarded];
  const isRule = new Set(rulePoints.map((p) => p.id));
  const points = addMissing(mergePoints(bare.points.filter((p) => isRule.has(p.id)), bare.points.filter((p) => !isRule.has(p.id)), hedged))
    .map((p) => (p.quote ? { ...p, quote: trimQuote(p.quote) } : p))
    .sort(
    (a, b) => a.dimension - b.dimension || (a.quote?.start ?? 1e9) - (b.quote?.start ?? 1e9),
  );

  return {
    original,
    points,
    questions: rankQuestions(points),
    readiness: readiness(points),
    mode,
    fallbackReason,
    discarded,
    elapsedMs: Date.now() - t0,
  };
}
