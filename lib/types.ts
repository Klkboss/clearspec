// Shared contract between the analysis pipeline and the UI.
// Every Confirmed or Unclear point must carry a verified quote from the original request.

export type DimensionId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

export type Label = "confirmed" | "unclear" | "missing";

export type PointSource = "rules" | "llm" | "user" | "reply";

export interface Quote {
  /** Exact text as it appears in the original request. */
  text: string;
  /** Character offset (inclusive) in the original request. */
  start: number;
  /** Character offset (exclusive) in the original request. */
  end: number;
}

export interface Point {
  id: string;
  dimension: DimensionId;
  label: Label;
  /** One-line plain statement of the point. */
  claim: string;
  /** Verified span in the original. Absent only for Missing or user-added points. */
  quote?: Quote;
  /** The flagged vague word, e.g. "modern". */
  vagueTerm?: string;
  /** Id of a point this one contradicts. */
  conflictWith?: string;
  /** Short reason shown in the UI. */
  why?: string;
  /** Suggested question for the client (set for vague terms and conflicts). */
  question?: string;
  source: PointSource;
  edited: boolean;
  /** True when the user (not the request) confirmed this point, e.g. from a call with the client. */
  userConfirmed?: boolean;
  /** Resolve mode: confirmed by the client's reply rather than the original request. */
  fromReply?: boolean;
  /** Verified span in the client's REPLY text (not the original request). */
  replyQuote?: Quote;
}

export type Priority = 1 | 2 | 3;

export interface Question {
  id: string;
  priority: Priority;
  dimension: DimensionId;
  text: string;
  /** Point ids this question resolves. */
  pointIds: string[];
}

export interface DiscardedPoint {
  claim: string;
  quote: string;
  reason: string;
}

export interface AnalysisResult {
  original: string;
  points: Point[];
  questions: Question[];
  /** Number of dimensions (out of 12) with at least one Confirmed point. */
  readiness: number;
  mode: "full" | "rules-only";
  /** Why the analysis fell back to rules-only, if it did. */
  fallbackReason?: string;
  /** Candidate points rejected by the verifier (shown in debug view). */
  discarded: DiscardedPoint[];
  elapsedMs: number;
}
