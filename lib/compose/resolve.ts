import type { AnalysisResult, DimensionId, Label, Point, Quote } from "../types";
import { valueOf } from "./brief";
import { negated, slot, valueKey, whichOf } from "../thread/analyze";
import { asPart, isPartType, itemCount, markUncertain, RATE_AFTER_RE, triggerOn } from "../engine/rules";

export interface ChangeLogEntry {
  pointId: string;
  dimension: DimensionId;
  /**
   * upgraded: an open (Unclear/Missing) point became Confirmed. added: a new confirmed fact.
   * changed: a confirmed value was replaced (the old point is Superseded). removed: the reply ruled a confirmed value out.
   * hedged: the reply doubts a confirmed value; both are Unclear now. open: the reply answered vaguely, the point stays open.
   */
  kind: "upgraded" | "added" | "changed" | "removed" | "hedged" | "open";
  /** The point's label before the reply (none for added facts). */
  beforeLabel?: Label;
  before?: string;
  after: string;
  /** Verified words from the client's reply, with offsets in that reply. */
  replyQuote: Quote;
  /** Which applied reply (1 = first) the quote is in. */
  reply: number;
}

/** How many log entries changed the spec: "open" entries are logged but change nothing. */
export const changeCount = (log: ChangeLogEntry[]) => log.filter((e) => e.kind !== "open").length;

/** One line per entry, for the page and the exports: "Changed: 4 pages → 6 pages". */
export function logText(e: ChangeLogEntry): string {
  const before = valueOf(e.before ?? "");
  const after = valueOf(e.after);
  switch (e.kind) {
    case "changed":
      return `Changed: ${before} → ${after}`;
    case "removed":
      return `Removed: ${before}`;
    case "added":
      return `Added: ${after}`;
    case "upgraded":
      return `Confirmed: ${after}`;
    case "hedged":
      return `Unclear: ${before} or ${after}?`;
    case "open":
      return `Still open: ${before}`;
  }
}

// Words too common to say two points are about the same thing ("page" in "menu page" and "FAQ page").
const GENERIC = new Set(["the", "and", "for", "with", "our", "your", "you", "yes", "not", "also", "add", "page", "screen", "section", "form", "post", "product", "item", "feature", "vague", "stated"]);
const words = (s: string) =>
  new Set((s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).map((w) => w.replace(/s$/, "")).filter((w) => w.length > 2 && !/^\d+$/.test(w) && !GENERIC.has(w)));
const shared = (a: Set<string>, b: Set<string>) => [...a].filter((w) => b.has(w)).length;
const wordsOf = (p: Point, q = p.quote ?? p.replyQuote) => words(`${valueOf(p.claim)} ${q?.text ?? ""} ${p.vagueTerm ?? ""}`);
/** A point that names several items ("Maybe a newsletter, maybe a photo gallery, maybe live chat"). */
const broad = (p: Point) => !!p.quote && itemCount(p.quote.text) > 1;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Resolve mode (I-3). `reply` is the client's reply run through the same pipeline,
 * so its quotes are verified against the REPLY text and its labels come from the same rules.
 * `replyNo` numbers the reply (1 = first applied) so the page can mark its quotes.
 *
 * Confirmed reply points:
 *  - close the open points they answer: the most specific one holding all the reply's words (shortest quote, then the
 *    same dimension; a point naming several items, "maybe a newsletter, maybe a gallery", never absorbs a reply naming
 *    one), else the one in its dimension sharing the most words; also every open point in the same one-value slot
 *    (one date answers "ASAP" and "before Diwali"); else the dimension's Missing point;
 *  - otherwise replace a different confirmed value in the same one-value slot (deadline, budget, "4 pages"),
 *    as later messages do in a thread: the old point is Superseded;
 *  - otherwise are added, unless the same value is already confirmed.
 * A confirmed value the reply rules out by name ("not WordPress", "4 nahi") is replaced by the reply's new value
 * in that dimension, or removed if there is none. Words the reply rules out are never facts.
 * Unclear reply points about a confirmed value (same slot, or the same item) make both Unclear, as in threads;
 * other vague answers leave the open point open and are logged.
 * The points passed in are not modified, so Undo can restore them.
 */
export function applyReply(points: Point[], reply: AnalysisResult, replyNo = 1): { points: Point[]; log: ChangeLogEntry[] } {
  const text = reply.original;
  const next = points.map((p) => ({ ...p }));
  const log: ChangeLogEntry[] = [];
  let n = next.filter((p) => p.id.startsWith("cr-")).length;
  const isOpen = (p: Point) => p.label === "unclear" || p.label === "missing";
  // A value an earlier reply confirmed is read in the reply's words: an added fact has no request quote,
  // and an upgraded one ("maybe 50 products" → "80 products") holds the reply's value now.
  const said = (p: Point): Point => (p.fromReply && p.replyQuote ? { ...p, quote: p.replyQuote } : p);
  const slotQ = (p: Point) => slot(said(p));
  // A reply amount followed by "per episode" is a rate: it never takes a total budget's slot.
  const slotOf = (r: Point) => (r.dimension === 7 && RATE_AFTER_RE.test(text.slice(r.quote!.end)) ? "rate" : slot(r));
  const sameValue = (q: Point, r: Point) => q.dimension === r.dimension && slotQ(q) === slotOf(r) && valueKey(said(q)) === valueKey(r);
  const entry = (e: Omit<ChangeLogEntry, "reply">) => log.push({ ...e, reply: replyNo });
  const touched = new Set<string>();
  const add = (r: Point, extra: Partial<Point>): Point => {
    const p: Point = { id: `cr-${++n}`, dimension: r.dimension, label: "confirmed", claim: r.claim, replyQuote: r.quote, fromReply: true, source: "reply", edited: false, ...extra };
    next.push(p);
    touched.add(p.id);
    return p;
  };

  // The reply is read alone, so "Yes to the blog" reads as a project type; with a main project in the request it is a part.
  const main = next.some((p) => p.dimension === 1 && p.quote && p.label !== "missing" && p.label !== "superseded" && !isPartType(p));
  const facts = reply.points
    .filter((r) => r.label !== "missing" && r.quote && !negated(text, r.quote.start, r.quote.end))
    .map((r) => (main && isPartType(r) ? asPart(r) : r));

  for (const r of facts.filter((r) => r.label === "confirmed")) {
    const open = next.filter((p) => p.dimension === r.dimension && isOpen(p) && !touched.has(p.id));
    const rw = wordsOf(r);
    // The most specific open point holding every word the reply quotes; a restated value reaches no other dimension.
    const quoted = words(r.quote!.text);
    const restated = next.some((q) => q.label === "confirmed" && sameValue(q, r));
    const holders = quoted.size
      ? next.filter((p) => isOpen(p) && p.label !== "missing" && !touched.has(p.id) && (p.dimension === r.dimension || !restated) && [...quoted].every((w) => wordsOf(p).has(w)))
      : [];
    const len = (p: Point) => (p.quote ?? p.replyQuote)?.text.length ?? Infinity;
    const specific = holders.filter((p) => !broad(p)).sort((a, b) => len(a) - len(b) || +(a.dimension !== r.dimension) - +(b.dimension !== r.dimension))[0];
    const scored = open.filter((p) => p.label !== "missing" && !broad(p)).map((p) => ({ p, s: shared(rw, wordsOf(p)) }));
    const best = holders.length ? specific : scored.filter((x) => x.s > 0).sort((a, b) => b.s - a.s)[0]?.p;
    let targets = [...(best ? [best] : []), ...open.filter((p) => p !== best && slotOf(r) !== null && slotQ(p) === slotOf(r) && p.label !== "missing")];
    if (!targets.length) targets = open.filter((p) => p.label === "missing");
    for (const t of targets) {
      entry({ pointId: t.id, dimension: t.dimension, kind: "upgraded", beforeLabel: t.label, before: t.claim, after: r.claim, replyQuote: r.quote! });
      Object.assign(t, { label: "confirmed", claim: r.claim, replyQuote: r.quote, fromReply: true, why: "Confirmed in the client's reply.", question: undefined, conflictWith: undefined, userConfirmed: false });
      touched.add(t.id);
    }
    if (targets.length) continue;

    const live = next.filter((p) => p.dimension === r.dimension && p.label === "confirmed");
    if (live.some((q) => sameValue(q, r))) continue; // restated, not new
    const replaced = live.filter((q) => !touched.has(q.id) && slotOf(r) !== null && slotQ(q) === slotOf(r));
    const p = add(r, { why: replaced.length ? "Changed in the client's reply." : "Added from the client's reply." });
    for (const q of replaced) {
      Object.assign(q, { label: "superseded", supersededBy: p.id, conflictWith: undefined, question: undefined, why: `Changed in the client's reply: “${r.quote!.text}”.` });
      entry({ pointId: p.id, dimension: r.dimension, kind: "changed", beforeLabel: "confirmed", before: q.claim, after: r.claim, replyQuote: r.quote! });
    }
    if (!replaced.length) entry({ pointId: p.id, dimension: r.dimension, kind: "added", after: r.claim, replyQuote: r.quote! });
  }

  // "not WordPress", "4 nahi": a confirmed value the reply rules out by name.
  for (const q of next.filter((p) => p.label === "confirmed" && said(p).quote && !touched.has(p.id))) {
    // By its quote or its value: an AI quote can be wider ("built on WordPress") than the words ruled out.
    const names = [...new Set([said(q).quote!.text, valueOf(q.claim)])].map(escape).join("|");
    const re = new RegExp(`(?<![\\p{L}\\p{N}])(?:${names})(?![\\p{L}\\p{N}])`, "giu");
    const hit = [...text.matchAll(re)].find((m) => negated(text, m.index!, m.index! + m[0].length));
    if (!hit) continue;
    const ruled: Quote = { text: hit[0], start: hit.index!, end: hit.index! + hit[0].length };
    // The reply's new value in this dimension replaces it ("Webflow, not WordPress"); with none, it is removed.
    const added = log.find((e) => e.kind === "added" && e.dimension === q.dimension);
    if (added) {
      Object.assign(added, { kind: "changed", beforeLabel: "confirmed", before: q.claim });
      Object.assign(q, { label: "superseded", supersededBy: added.pointId, conflictWith: undefined, question: undefined, why: `Changed in the client's reply: “${added.replyQuote.text}”.` });
      Object.assign(next.find((p) => p.id === added.pointId)!, { why: "Changed in the client's reply." });
    } else {
      Object.assign(q, { label: "superseded", conflictWith: undefined, question: undefined, why: `Ruled out in the client's reply: “${ruled.text}”.` });
      entry({ pointId: q.id, dimension: q.dimension, kind: "removed", beforeLabel: "confirmed", before: q.claim, after: q.claim, replyQuote: ruled });
    }
    touched.add(q.id);
  }

  // The client's words must show the doubt (a hedge, vague word or approximation in its clause), so an
  // AI doubt with none ("Budget same rahega") never demotes a confirmed value.
  const shown = (r: Point) => triggerOn(r.quote!, r.quote!) || markUncertain(text, [{ ...r, label: "confirmed" }])[0].label === "unclear";
  for (const r of facts.filter((r) => r.label === "unclear")) {
    // A doubt about a confirmed value: both become Unclear and point at each other.
    const doubted = !shown(r) ? [] : next.filter((q) => q.dimension === r.dimension && q.label === "confirmed" && !touched.has(q.id) && ((slotOf(r) !== null && slotQ(q) === slotOf(r)) || sameValue(q, r)));
    if (doubted.length) {
      const first = (q: Point) => said(q).quote?.text ?? valueOf(q.claim);
      const p = add(r, { label: "unclear", conflictWith: doubted[0].id, question: whichOf(first(doubted[0]), r.quote!.text), why: "The client's reply is not certain." });
      for (const q of doubted) {
        Object.assign(q, { label: "unclear", conflictWith: p.id, question: whichOf(first(q), r.quote!.text), why: `The client's reply is less certain: “${r.quote!.text}”.` });
        touched.add(q.id);
        entry({ pointId: p.id, dimension: r.dimension, kind: "hedged", beforeLabel: "confirmed", before: q.claim, after: r.claim, replyQuote: r.quote! });
      }
      continue;
    }
    // Logged only: the open point this vague answer is about stays open.
    const open = next.filter((p) => p.dimension === r.dimension && isOpen(p) && !touched.has(p.id) && !log.some((e) => e.pointId === p.id));
    const rw = wordsOf(r);
    const t = open.find((p) => shared(rw, wordsOf(p)) > 0) ?? open.find((p) => slotQ(p) !== null && slotQ(p) === slotOf(r)) ?? open[0];
    if (t) entry({ pointId: t.id, dimension: r.dimension, kind: "open", beforeLabel: t.label, before: t.claim, after: r.claim, replyQuote: r.quote! });
  }
  return { points: next, log };
}

/** An entry as one export line, with the client's words. */
export const logLine = (e: ChangeLogEntry) => `${logText(e)} (client: “${e.replyQuote.text}”)`;
