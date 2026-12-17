import type { AnalysisResult, DiscardedPoint, Message, Point } from "../types";
import { analyze, MAX_INPUT, type AnalyzeOptions } from "../analyze";
import { addMissing, rankQuestions, readiness } from "../compose/assemble";
import { findConflicts, partsAsDeliverables, RATE_WORD_RE } from "../engine/rules";
import { trimQuote, verifyQuote } from "../verify/verify";
import type { ThreadCandidate, ThreadPromptMessage } from "../llm/extract";
import { chunks, splitThread, type SplitOptions } from "./split";

export const MAX_THREAD = 20_000;
export const MAX_MESSAGES = 40;

export interface ThreadAnalyzeOptions extends AnalyzeOptions {
  /** ONE AI call for the whole thread (single requests use `propose`). Omit for rules-only. */
  proposeThread?: (messages: ThreadPromptMessage[]) => Promise<ThreadCandidate[]>;
}

export interface ThreadOptions extends SplitOptions {
  /** The sender who is the client. Defaults to the first sender who is not "You". Ignored for plain threads and documents. */
  client?: string | null;
}

export const defaultClient = (senders: (string | null)[]) => senders.find((s) => s && !/^you$/i.test(s)) ?? null;

/** Input limits for the API and the page. Null when the input is fine. */
export function checkInput(text: string, opts: ThreadOptions = {}): string | null {
  if (text.length > MAX_THREAD) return `Requests are limited to ${MAX_INPUT} characters, and threads or documents to ${MAX_THREAD}.`;
  const split = splitThread(text, opts);
  if (!split) return text.length > MAX_INPUT ? `Requests are limited to ${MAX_INPUT} characters.` : null;
  if (split.messages.length > MAX_MESSAGES) return `Threads are limited to ${MAX_MESSAGES} messages.`;
  return null;
}

// A reply that only acknowledges the message before it (English and Hinglish).
const ACK =
  /^(?:(?:ok(?:ay|k)?|yes|yeah|yep|yup|sure|done|fine|agreed|perfect|great|cool|noted|sounds (?:good|great|fine)|looks good|go ahead|haan(?: ji)?|han|ha|ji|ji haan|theek hai|thik hai|theek h|thik h|chalega|chalo|bilkul|👍|👌|🙏|✅|🆗)[\s,.!]*)+$/iu;
export const isAck = (s: string) => ACK.test(s.replace(/[\u{1F3FB}-\u{1F3FF}️‍]/gu, "").trim());

// A correction in a later message: "actually", "instead", "change … to", "not 3", "4 nahi, 6 karo".
const CORRECTION = /\b(?:actually|instead|change[ds]?\b.{0,30}?\bto|make it|scratch that|correction|rather|not|nahi|nahin)\b/i;
// "₹80,000, not ₹60,000" / "an app, not a website" / "4 nahi": the ruled-out value is not a fact.
const NEG_BEFORE = /\b(?:not|no|instead of|rather than)\s+(?:an?\s+|the\s+)?$/i;
const NEG_AFTER = /^\s*(?:nahi|nahin|nai)\b/i;

export const negated = (body: string, start: number, end: number) => NEG_BEFORE.test(body.slice(Math.max(0, start - 20), start)) || NEG_AFTER.test(body.slice(end, end + 8));

const COUNT_UNIT = /\b\d+(?:\s*(?:-|–|to)\s*\d+)?\s+([a-z]+)/i;

/** Dimensions that hold one value, so a later value replaces an earlier one. Lists (pages, features…) only change on an explicit correction. */
export function slot(p: Point): string | null {
  if (p.dimension === 6) return "deadline";
  // A per-unit price ("₹1,500 per episode") and a total budget are different values: neither replaces the other.
  if (p.dimension === 7) return p.quote && RATE_WORD_RE.test(p.quote.text) ? "rate" : "budget";
  const unit = p.dimension === 2 && p.quote ? COUNT_UNIT.exec(p.quote.text)?.[1] : undefined;
  return unit ? `count:${unit.toLowerCase().replace(/s$/, "")}` : null;
}

/** "₹80,000" → "80000", "20 Jan 2027" and "20 January 2027" → "jan202027" (the month counts: 1 June ≠ 1 July); text without digits compares as words. */
export const valueKey = (p: Point) => {
  const t = (p.quote?.text ?? p.claim).toLowerCase();
  const digits = t.replace(/\D/g, "");
  const months = t.match(/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/g)?.join("") ?? "";
  return digits ? months + digits : t.replace(/\s+/g, " ").trim();
};
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ");
/** The question when a later, less certain value meets a confirmed one. */
export const whichOf = (first: string, then: string) => `You first said “${first}”, then “${then}”. Which should we plan for?`;
/** Conflicting wishes found by wording ("simple" vs "premium") are about scope, not a value, so supersession leaves them alone. */
const wording = (p: Point) => p.claim.startsWith("Conflicting");

/**
 * Later messages win: in a one-value slot any new confirmed value replaces the old one (an earlier vague
 * or hedged point in that slot is answered by it); elsewhere only a correction that names the old words does.
 * A later hedge does not replace a confirmed value: both become Unclear and point at each other.
 */
function supersede(points: Point[], body: (n: number) => string) {
  const live = (q: Point) => !!q.message && q.label !== "superseded" && !q.agreedIn && !wording(q);
  const order = points.filter(live).sort((a, b) => a.message! - b.message! || a.quote!.start - b.quote!.start);
  for (const p of order) {
    if (p.label === "superseded") continue;
    const earlier = points.filter((q) => live(q) && q.message! < p.message! && q.dimension === p.dimension);
    const s = slot(p);
    if (p.label === "confirmed") {
      const corrects = CORRECTION.test(body(p.message!));
      for (const q of earlier) {
        const sameSlot = s !== null && slot(q) === s;
        const replace = sameSlot
          ? !(q.label === "confirmed" && valueKey(q) === valueKey(p))
          : corrects && q.label === "confirmed" && norm(body(p.message!)).includes(norm(q.quote!.text));
        if (replace)
          Object.assign(q, { label: "superseded", supersededBy: p.id, conflictWith: undefined, question: undefined, why: `Replaced in message ${p.message}: “${p.quote!.text}”.` });
      }
    } else if (p.label === "unclear" && s) {
      for (const q of earlier) {
        if (q.label !== "confirmed" || slot(q) !== s) continue;
        const question = whichOf(q.quote!.text, p.quote!.text);
        Object.assign(q, { label: "unclear", conflictWith: p.id, question, why: `Message ${p.message} is less certain: “${p.quote!.text}”.` });
        p.question ??= question;
      }
    }
  }
}

/** Parts of one document are not ordered messages: a one-value slot with two values is a conflict, not a correction. */
function disagree(points: Point[]) {
  const conf = points.filter((p) => p.label === "confirmed" && p.message && slot(p));
  for (const p of conf)
    for (const q of conf) {
      if (q.message! >= p.message! || slot(q) !== slot(p) || valueKey(q) === valueKey(p)) continue;
      const question = `The document says “${q.quote!.text}” in one place and “${p.quote!.text}” in another. Which is right?`;
      Object.assign(q, { label: "unclear", conflictWith: p.id, question, why: `Part ${p.message} says “${p.quote!.text}”.` });
      Object.assign(p, { label: "unclear", conflictWith: q.id, question, why: `Part ${q.message} says “${q.quote!.text}”.` });
    }
}

/**
 * Entry point for pasted text and uploaded documents. A single message runs the original pipeline unchanged.
 * A thread: one AI call proposes points for the whole conversation; each client message then runs the same
 * pipeline with the proposals that name it (quotes verified inside that message), and the points
 * are merged in message order with supersession. Provider messages are shown but read only when the client's
 * next message just acknowledges them, and then only as Unclear.
 */
export async function analyzeInput(input: string, topts: ThreadOptions = {}, opts: ThreadAnalyzeOptions = {}): Promise<AnalysisResult> {
  const t0 = Date.now();
  const text = input.slice(0, MAX_THREAD);
  const split = splitThread(text, topts);
  if (!split) return analyze(input, opts);

  const named = split.kind === "whatsapp" || split.kind === "email";
  const senders = split.messages.map((m) => m.sender);
  const client = !named ? null : topts.client && senders.includes(topts.client) ? topts.client : defaultClient(senders);
  const messages: Message[] = split.messages.map((m, i) => ({
    n: i + 1,
    sender: m.sender,
    time: m.time,
    fromClient: !named || (m.sender !== null && m.sender === client),
    start: m.start,
    end: m.end,
  }));
  const body = (n: number) => split.messages[n - 1].body;
  const acked = new Set(messages.filter((m) => named && !m.fromClient && messages[m.n]?.fromClient && isAck(body(m.n + 1))).map((m) => m.n));
  const toRead = messages.filter((m) => m.fromClient || acked.has(m.n));

  // One AI call for the whole thread; provider messages go along as context only.
  let candidates: ThreadCandidate[] | null = null;
  let aiError: string | undefined;
  if (opts.proposeThread) {
    try {
      candidates = await opts.proposeThread(messages.map((m) => ({ n: m.n, sender: m.sender, time: m.time, fromClient: m.fromClient, text: body(m.n).trim() })));
    } catch (e) {
      aiError = (e as Error).message.slice(0, 120);
    }
  }
  const discarded: DiscardedPoint[] = [];
  for (const c of candidates ?? [])
    if (!messages[c.message - 1]?.fromClient) discarded.push({ claim: c.claim, quote: c.quote, reason: `Attributed to message ${c.message}, which is not the client's.` });

  let points: Point[] = [];
  for (const m of toRead) {
    // A message longer than one request is read in parts, so nothing is cut off; each AI quote goes to the part it is in.
    const parts = chunks(body(m.n), 0, body(m.n).length);
    const mine = m.fromClient && candidates ? candidates.filter((c) => c.message === m.n) : null;
    const partOf = (c: ThreadCandidate) => Math.max(0, parts.findIndex((p) => verifyQuote(body(m.n).slice(p.start, p.end), c.quote).quote));
    for (const [k, part] of parts.entries()) {
      // Each part runs the single-request pipeline; AI quotes are verified only inside this message.
      const own = mine?.filter((c) => parts.length === 1 || partOf(c) === k);
      const r = await analyze(body(m.n).slice(part.start, part.end), own ? { propose: async () => own } : {});
      discarded.push(...r.discarded);
      const off = m.start + part.start;
      const pre = `m${m.n}${parts.length > 1 ? `p${k + 1}` : ""}-`;
      const shifted = r.points
        .filter((p) => p.label !== "missing" && p.quote)
        .filter((p) => !m.fromClient || !negated(body(m.n), part.start + p.quote!.start, part.start + p.quote!.end))
        .map((p): Point => {
          const start = p.quote!.start + off;
          const end = p.quote!.end + off;
          return {
            ...p,
            id: pre + p.id,
            conflictWith: p.conflictWith && pre + p.conflictWith,
            message: m.n,
            part: parts.length > 1 ? k + 1 : undefined,
            quote: { text: text.slice(start, end), start, end },
          };
        });
      if (m.fromClient) {
        points.push(...shifted);
        continue;
      }
      const ack = messages[m.n];
      const ackQuote = trimQuote({ text: text.slice(ack.start, ack.end), start: ack.start, end: ack.end });
      for (const p of shifted)
        points.push({
          ...p,
          label: "unclear",
          conflictWith: undefined,
          agreedIn: ack.n,
          ackQuote,
          why: "Agreed in chat, so confirm it in writing.",
          question: `In chat you agreed to “${p.quote!.text}”. Can you confirm it in writing?`,
        });
    }
  }

  // Clashing wishes across messages ("simple" in one, "premium" in another), found over the client's words only.
  const chars = text.replace(/[^\n]/g, " ").split("");
  for (const m of messages) if (m.fromClient) for (let i = 0; i < body(m.n).length; i++) chars[m.start + i] = body(m.n)[i];
  const msgAt = (pos: number) => messages.find((m) => pos >= m.start && pos < m.end)?.n;
  const cross = findConflicts(chars.join(""), points, (a, b) => msgAt(a.start) !== msgAt(b.start)).map((c) => ({ ...c, id: `x-${c.id}`, quote: trimQuote(c.quote!), message: msgAt(c.quote!.start) }));
  // As in a single request, the clash replaces the plain vague-term point on the same words.
  const clash = new Set(cross.map((c) => `${c.quote!.start}:${c.quote!.end}`));
  points = [...points.filter((p) => !(p.vagueTerm && clash.has(`${p.quote!.start}:${p.quote!.end}`))), ...cross];
  // "Add a blog" in message 5 of a thread about a website: a deliverable, like in one request.
  points = partsAsDeliverables(points, text);

  if (split.kind === "document") disagree(points);
  else supersede(points, body);

  const all = addMissing(points).sort((a, b) => a.dimension - b.dimension || (a.quote?.start ?? 1e9) - (b.quote?.start ?? 1e9));
  return {
    original: text,
    points: all,
    questions: rankQuestions(all),
    readiness: readiness(all),
    mode: candidates ? "full" : "rules-only",
    fallbackReason: !opts.proposeThread
      ? "No AI model configured."
      : aiError
        ? `AI step skipped: ${aiError}. Showing the rules-only analysis (still fully verified).`
        : undefined,
    discarded,
    elapsedMs: Date.now() - t0,
    thread: { kind: split.kind, messages, client },
  };
}
