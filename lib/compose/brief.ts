import type { DimensionId, Point, Question } from "../types";
import { DIMENSIONS } from "../dimensions";

export const TBC = "To be confirmed";

export interface BriefField {
  dimension: DimensionId;
  field: string;
  /** Values taken only from Confirmed points. Empty means To be confirmed. */
  values: string[];
  /** User-typed override. When set, it replaces the generated values. */
  override?: string;
  /** Provenance: ids of the Confirmed points the values came from. */
  sourceIds: string[];
  /** Some values came from the client's later reply (Resolve mode), not the request. */
  fromReply: boolean;
  /** Some values were confirmed by the user, not written by the client. */
  byYou: boolean;
  /** Point ids still open for this field (Unclear/Missing). */
  openPointIds: string[];
}

/** Strips "Feature: " style prefixes so the brief reads cleanly. */
export const valueOf = (claim: string) => {
  const i = claim.indexOf(": ");
  return i > 0 && i < 30 ? claim.slice(i + 2) : claim;
};

/**
 * Builds the brief from Confirmed points ONLY. No model writes this text:
 * every value is either a confirmed claim, the user's own edit, or "To be confirmed".
 */
export function composeBrief(points: Point[], overrides: Partial<Record<DimensionId, string>> = {}): BriefField[] {
  return DIMENSIONS.map((d) => {
    const confirmed = points.filter((p) => p.dimension === d.id && p.label === "confirmed");
    const open = points.filter((p) => p.dimension === d.id && (p.label === "unclear" || p.label === "missing"));
    const values = [...new Set(confirmed.map((p) => valueOf(p.claim)))];
    const override = overrides[d.id];
    return {
      dimension: d.id,
      field: d.briefField,
      values,
      override: override !== undefined && override.trim() !== "" ? override : undefined,
      sourceIds: confirmed.map((p) => p.id),
      fromReply: confirmed.some((p) => p.fromReply),
      byYou: confirmed.some((p) => p.userConfirmed),
      openPointIds: open.map((p) => p.id),
    };
  });
}

export const fieldText = (f: BriefField) => f.override ?? (f.values.length ? f.values.join("; ") : TBC);

/** Deliverables checklist: confirmed items from type, deliverables, features, content and platform. */
export function composeChecklist(points: Point[]): { id: string; text: string }[] {
  const dims: DimensionId[] = [1, 2, 3, 4, 9, 12];
  const seen = new Set<string>();
  return points
    .filter((p) => p.label === "confirmed" && dims.includes(p.dimension))
    .sort((a, b) => a.dimension - b.dimension)
    .map((p) => ({ id: p.id, text: valueOf(p.claim) }))
    .filter((i) => (seen.has(i.text.toLowerCase()) ? false : (seen.add(i.text.toLowerCase()), true)));
}

const pLabel = (p: number) => (p === 1 ? "P1" : p === 2 ? "P2" : "P3");

export function questionsMessage(questions: Question[], greeting = "Hi! Thanks for reaching out."): string {
  if (!questions.length) return "";
  const lines = questions.map((q, i) => `${i + 1}. ${q.text}`);
  return `${greeting} A few quick questions so we build exactly what you need:\n\n${lines.join("\n")}\n\nThanks!`;
}

/** `changes`: the change log as lines ("Changed: 4 pages → 6 pages (client: “6 pages”)"); the section is left out when empty. */
export function briefMarkdown(fields: BriefField[], checklist: { text: string }[], questions: Question[], original: string, changes: string[] = []): string {
  const rows = fields.map((f) => `| ${f.field} | ${fieldText(f).replace(/\|/g, "\\|")}${f.override ? " _(edited)_" : f.byYou ? " _(confirmed by you)_" : f.fromReply ? " _(client reply)_" : ""} |`);
  const out = [
    "# Project brief (draft)",
    "",
    "_Built only from details the client stated (in the request or a later reply) or that you confirmed, as marked. Fields marked “To be confirmed” need the client's answer._",
    "",
    "| Field | Detail |",
    "| --- | --- |",
    ...rows,
    "",
    "## Deliverables checklist",
    "",
    ...(checklist.length ? checklist.map((c) => `- [ ] ${c.text}`) : ["- [ ] To be confirmed"]),
    "",
    "## Questions for the client",
    "",
    ...questions.map((q, i) => `${i + 1}. **${pLabel(q.priority)}** ${q.text}`),
    "",
    ...(changes.length ? ["## Changes from the client's reply", "", ...changes.map((c) => `- ${c}`), ""] : []),
    "## Original request",
    "",
    ...original.split("\n").map((l) => `> ${l}`),
    "",
  ];
  return out.join("\n");
}

export function briefPlainText(fields: BriefField[], checklist: { text: string }[], changes: string[] = []): string {
  return [
    "PROJECT BRIEF (DRAFT)",
    "",
    ...fields.map((f) => `${f.field}: ${fieldText(f)}`),
    "",
    "DELIVERABLES CHECKLIST",
    ...(checklist.length ? checklist.map((c) => `[ ] ${c.text}`) : ["[ ] To be confirmed"]),
    ...(changes.length ? ["", "CHANGES FROM THE CLIENT'S REPLY", ...changes.map((c) => `- ${c}`)] : []),
  ].join("\n");
}
