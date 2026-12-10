import type { DiscardedPoint, DimensionId, Point } from "../types";
import { GROUPS } from "../engine/lexicon";
import { findVagueTerms } from "../engine/rules";
import { DATE_RE, DURATION_RE, MONEY_RE, COUNT_RE, hasMatch } from "../engine/patterns";
import { verifyQuote } from "./verify";

export interface CandidatePoint {
  dimension: DimensionId;
  label: "confirmed" | "unclear";
  claim: string;
  quote: string;
  why?: string | null;
}

/** Dimension-specific evidence: a Confirmed point in these dimensions must contain hard facts. */
const GUARDS: Partial<Record<DimensionId, { test: (q: string) => boolean; why: string }>> = {
  6: { test: (q) => hasMatch(DATE_RE, q) || hasMatch(DURATION_RE, q), why: "No calendar date or concrete duration is stated." },
  7: { test: (q) => hasMatch(MONEY_RE, q), why: "No amount or range is stated." },
};

let counter = 0;
export const resetLabelIds = () => {
  counter = 0;
};

/**
 * The Assumption Firewall's deciding step for LLM proposals:
 *  1. The quote must exist in the original (exact, or fuzzy ≥ 0.90 snapped to the real words). Otherwise: discard.
 *  2. A "confirmed" quote that contains a vague term for the same dimension becomes Unclear.
 *  3. Deadlines need a date/duration and budgets need an amount, or they become Unclear.
 * The LLM never decides on its own that something is confirmed.
 */
export function applyLabelRules(
  original: string,
  candidates: CandidatePoint[],
): { points: Point[]; discarded: DiscardedPoint[] } {
  const points: Point[] = [];
  const discarded: DiscardedPoint[] = [];

  for (const c of candidates) {
    const v = verifyQuote(original, c.quote);
    if (!v.quote) {
      discarded.push({
        claim: c.claim,
        quote: c.quote,
        reason: `Quote not found in the request (best match ${(v.score * 100).toFixed(0)}%).`,
      });
      continue;
    }

    let label = c.label;
    let why = c.why ?? undefined;
    let vagueTerm: string | undefined;
    let question: string | undefined;

    const vagueInQuote = findVagueTerms(v.quote.text).find((h) => h.term.dimension === c.dimension);
    if (vagueInQuote) {
      vagueTerm = vagueInQuote.text;
      question = GROUPS[vagueInQuote.term.group].question(vagueInQuote.text);
      if (label === "confirmed") {
        label = "unclear";
        why = GROUPS[vagueInQuote.term.group].why(vagueInQuote.text);
      }
    }

    const guard = GUARDS[c.dimension];
    if (label === "confirmed" && guard && !guard.test(v.quote.text)) {
      label = "unclear";
      why = guard.why;
    }
    // Page counts claimed without a number in the quote are not confirmed counts.
    if (label === "confirmed" && c.dimension === 2 && /\b\d+\s+pages?\b/i.test(c.claim) && !hasMatch(COUNT_RE, v.quote.text)) {
      label = "unclear";
      why = "The request does not state a page count.";
    }

    points.push({
      id: `l-${++counter}`,
      dimension: c.dimension,
      label,
      claim: c.claim.trim(),
      quote: v.quote,
      vagueTerm,
      why: why ?? (v.method === "fuzzy" ? "Quote matched approximately and was aligned to the original words." : undefined),
      question,
      source: "llm",
      edited: false,
    });
  }
  return { points, discarded };
}
