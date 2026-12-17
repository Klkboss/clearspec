import type { DiscardedPoint, DimensionId, Point } from "../types";
import { GROUPS } from "../engine/lexicon";
import { APPROX, findVagueTerms, markUncertain, perBefore, triggerOn } from "../engine/rules";
import { DATE_RE, DURATION_RE, MONEY_RE, COUNT_RE, findAll, hasMatch, phraseRegex } from "../engine/patterns";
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
    if (!c.quote.trim()) {
      discarded.push({ claim: c.claim, quote: c.quote, reason: "No quote: the AI named a point the text does not state." });
      continue;
    }
    const v = verifyQuote(original, c.quote);
    if (!v.quote) {
      discarded.push({
        claim: c.claim,
        quote: c.quote,
        reason: `Quote not found in the request (best match ${(v.score * 100).toFixed(0)}%).`,
      });
      continue;
    }

    // "1 point per ₹100": every amount in the quote is a rate's divisor, so this is no budget.
    const money = c.dimension === 7 ? findAll(MONEY_RE, v.quote.text) : [];
    if (money.length && money.every((m) => perBefore(original, v.quote!.start + m.start))) {
      discarded.push({ claim: c.claim, quote: c.quote, reason: "A rate (“per …”), not the project budget." });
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

/** A reason that names what exactly is missing (a count, date, amount, platform…), not just "not detailed". */
const SPECIFIC_WHY =
  /\b(?:how many|how much|which|when|who|number|count|quantity|dates?|deadline|year|amount|price|cost|figure|currency|platform|technology|tech stack|framework|language|tool|integration|gateway|provider|hosting|domain|format)\b/i;
const APPROX_WORD_RE = phraseRegex(APPROX);

const overlap = (a: Point, b: Point) => !!a.quote && !!b.quote && a.quote.start < b.quote.end && b.quote.start < a.quote.end;

/**
 * An AI Unclear point must show its doubt in the client's words: a vague word, a reference ("like X"), a hedge,
 * an approximation or a conflict. Without one, the AI's doubt can't be checked, so:
 *  - over a Confirmed point on the same dimension it is dropped (the amber mark would hide a verified fact);
 *  - elsewhere it stays only if its reason names a specific missing detail ("no page count").
 * Runs after markUncertain, so `points` carry their final hedged labels.
 */
export function dropBareDoubts(original: string, points: Point[]): { points: Point[]; discarded: DiscardedPoint[] } {
  const discarded: DiscardedPoint[] = [];
  const kept = points.filter((p) => {
    if (p.source !== "llm" || p.label !== "unclear" || !p.quote || p.conflictWith) return true;
    // A trigger in its own words, or a hedge elsewhere in its clause ("Hosting, not sure yet").
    // "around ₹40,000" counts too, though the rules keep that one as an approximate Confirmed budget.
    if (triggerOn(p.quote, p.quote) || hasMatch(APPROX_WORD_RE, p.quote.text) || markUncertain(original, [{ ...p, label: "confirmed" }])[0].label === "unclear") return true;
    const fact = points.find((q) => q.label === "confirmed" && q.dimension === p.dimension && overlap(p, q));
    if (!fact && SPECIFIC_WHY.test(p.why ?? "")) return true;
    discarded.push({
      claim: p.claim,
      quote: p.quote.text,
      reason: fact
        ? `Discarded: doubt without vague words over the Confirmed “${fact.quote!.text}”.`
        : "Discarded: doubt without vague words, and its reason names no specific missing detail.",
    });
    return false;
  });
  return { points: kept, discarded };
}
