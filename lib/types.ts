// Shared contract between the analysis pipeline and the UI.
// Every Confirmed or Unclear point must carry a verified quote from the original request.

export type DimensionId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

/** superseded: a later message in a thread replaced this value (it stays visible, struck through). */
export type Label = "confirmed" | "unclear" | "missing" | "superseded";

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
  /** Thread input: number of the message (1 = oldest) the quote sits in. The quote's offsets are in the whole thread. */
  message?: number;
  /** Thread input: a message over 4,000 characters is read in parts; this is the part (1-based) the quote is in. */
  part?: number;
  /** Thread input: id of the later point that replaced this one (label "superseded"). */
  supersededBy?: string;
  /** Thread input: the provider proposed this and the client acknowledged it in this message ("ok", "haan"). Always Unclear. */
  agreedIn?: number;
  /** The client's acknowledgement, in thread offsets. */
  ackQuote?: Quote;
}

export type ThreadKind = "whatsapp" | "email" | "plain" | "document";

export interface Message {
  /** 1 = oldest. */
  n: number;
  /** Null when the format names no sender (plain threads, a headerless quote). */
  sender: string | null;
  /** The header's time or date as written, e.g. "10:15 AM"; null when there is none. */
  time: string | null;
  /** Only the client's messages are read as facts. */
  fromClient: boolean;
  /** Offsets of the message body in the thread. */
  start: number;
  end: number;
}

export interface ThreadInfo {
  kind: ThreadKind;
  messages: Message[];
  /** The sender picked as the client; null for plain threads and documents, where every message is the client's. */
  client: string | null;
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

// ---- Brief Audit: a brief written by someone else, checked line by line against the request ----

export type AuditLabel = "supported" | "assumed" | "contradicted";

export interface AuditItem {
  id: string;
  /** Character offsets of the line's text in the BRIEF (list markers and table pipes excluded). */
  start: number;
  end: number;
  text: string;
  kind: "heading" | "bullet" | "row" | "sentence";
  /** null for structure only: bare section titles ("## Timeline") and table header rows. */
  label: AuditLabel | null;
  /** Verified spans in the REQUEST: the support (Supported) or the conflicting statement (Contradicted). Empty for Assumed. */
  quotes: Quote[];
  why?: string;
  source: "rules" | "llm";
}

export interface AuditResult {
  request: string;
  brief: string;
  items: AuditItem[];
  counts: Record<AuditLabel, number>;
  mode: "full" | "rules-only";
  fallbackReason?: string;
  /** AI quotes rejected by the verifier. */
  discarded: DiscardedPoint[];
  elapsedMs: number;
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
  /** Set when the input was a thread or a long document split into parts. */
  thread?: ThreadInfo;
}
