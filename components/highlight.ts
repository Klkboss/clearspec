import type { Point } from "@/lib/types";
import { isConflict } from "../lib/compose/assemble";

export interface Segment {
  start: number;
  end: number;
  text: string;
  /** Points whose quote covers this segment. */
  pointIds: string[];
  /** Strongest mark among covering points: conflict beats unclear beats confirmed beats superseded. */
  label?: "confirmed" | "unclear" | "conflict" | "superseded";
}

/**
 * Splits the original text into segments at every quote boundary, so
 * overlapping quotes still render as non-overlapping highlighted runs.
 */
export function segmentText(text: string, points: Point[]): Segment[] {
  const quoted = points.filter((p) => p.quote && p.label !== "missing");
  // Both sides of a clash get the conflict mark: the conflict point and the point it names.
  const clashing = new Set(points.filter(isConflict).flatMap((p) => [p.id, p.conflictWith ?? ""]));
  const cuts = new Set<number>([0, text.length]);
  for (const p of quoted) {
    cuts.add(Math.max(0, Math.min(text.length, p.quote!.start)));
    cuts.add(Math.max(0, Math.min(text.length, p.quote!.end)));
  }
  const sorted = [...cuts].sort((a, b) => a - b);
  const segs: Segment[] = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    const start = sorted[i];
    const end = sorted[i + 1];
    if (end <= start) continue;
    const covering = quoted.filter((p) => p.quote!.start <= start && p.quote!.end >= end);
    const label = covering.some((p) => p.label === "unclear" && clashing.has(p.id))
      ? "conflict"
      : covering.some((p) => p.label === "unclear")
        ? "unclear"
        : covering.some((p) => p.label === "confirmed")
          ? "confirmed"
          : covering.some((p) => p.label === "superseded")
            ? "superseded"
            : undefined;
    segs.push({ start, end, text: text.slice(start, end), pointIds: covering.map((p) => p.id), label });
  }
  return segs;
}

/** The segments inside [start, end), cut at its edges: one thread message's share of the marked-up text. */
export function clipSegments(segs: Segment[], start: number, end: number): Segment[] {
  return segs
    .filter((s) => s.start < end && start < s.end)
    .map((s) => {
      const a = Math.max(s.start, start);
      const b = Math.min(s.end, end);
      return { ...s, start: a, end: b, text: s.text.slice(a - s.start, b - s.start) };
    });
}
