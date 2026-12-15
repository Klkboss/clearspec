import type { AnalysisResult, DimensionId, Label, Point } from "../types";
import { valueOf } from "./brief";

export interface ChangeLogEntry {
  pointId: string;
  dimension: DimensionId;
  /** upgraded: an open (Unclear/Missing) point became Confirmed. added: a new confirmed fact. open: the reply answered vaguely, the point stays open. */
  kind: "upgraded" | "added" | "open";
  /** The point's label before the reply (none for added facts). */
  beforeLabel?: Label;
  before?: string;
  after: string;
  /** Verified words from the client's reply. */
  replyQuote: string;
}

/** How many log entries changed the spec: "open" entries are logged but change nothing. */
export const changeCount = (log: ChangeLogEntry[]) => log.filter((e) => e.kind !== "open").length;

/**
 * Resolve mode (I-3). `reply` is the client's reply run through the same pipeline,
 * so its quotes are verified against the REPLY text and its labels come from the same rules.
 * Only Confirmed reply points change anything: each closes the first open point in its
 * dimension, or is added as a new fact. Vague answers leave the point open.
 */
export function applyReply(points: Point[], reply: AnalysisResult): { points: Point[]; log: ChangeLogEntry[] } {
  const next = points.map((p) => ({ ...p }));
  const log: ChangeLogEntry[] = [];
  let n = next.filter((p) => p.id.startsWith("cr-")).length;
  // Superseded points are history, not open questions.
  const isOpen = (p: Point) => p.label === "unclear" || p.label === "missing";
  const same = (a: string, b: string) => valueOf(a).trim().toLowerCase() === valueOf(b).trim().toLowerCase();

  for (const r of reply.points) {
    if (r.label !== "confirmed" || !r.quote) continue;
    const open = next.find((p) => p.dimension === r.dimension && isOpen(p));
    if (open) {
      log.push({ pointId: open.id, dimension: r.dimension, kind: "upgraded", beforeLabel: open.label, before: open.claim, after: r.claim, replyQuote: r.quote.text });
      Object.assign(open, {
        label: "confirmed",
        claim: r.claim,
        replyQuote: r.quote,
        fromReply: true,
        why: "Confirmed in the client's reply.",
        question: undefined,
        conflictWith: undefined,
        userConfirmed: false,
      });
      continue;
    }
    if (next.some((p) => p.dimension === r.dimension && p.label === "confirmed" && same(p.claim, r.claim))) continue;
    const id = `cr-${++n}`;
    next.push({
      id,
      dimension: r.dimension,
      label: "confirmed",
      claim: r.claim,
      replyQuote: r.quote,
      fromReply: true,
      why: "Added from the client's reply.",
      source: "reply",
      edited: false,
    });
    log.push({ pointId: id, dimension: r.dimension, kind: "added", after: r.claim, replyQuote: r.quote.text });
  }
  // Runs after the confirmed pass so a point this reply closes is not also logged as still open.
  for (const r of reply.points) {
    if (r.label === "confirmed" || !r.quote) continue;
    const open = next.find((p) => p.dimension === r.dimension && isOpen(p));
    if (!open || log.some((e) => e.pointId === open.id)) continue;
    log.push({ pointId: open.id, dimension: r.dimension, kind: "open", beforeLabel: open.label, before: open.claim, after: r.claim, replyQuote: r.quote.text });
  }
  return { points: next, log };
}
