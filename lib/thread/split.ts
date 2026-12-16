import type { ThreadKind } from "../types";
import { MAX_INPUT } from "../analyze";

/** One message as the splitter finds it. Offsets are in the thread text. */
export interface SplitMessage {
  sender: string | null;
  time: string | null;
  start: number;
  end: number;
  /**
   * The text the pipeline reads: thread.slice(start, end) with everything that is not this sender's own words
   * (quote markers, quoted lines) replaced by spaces. Same length, so offsets map back with one addition.
   */
  body: string;
}

export interface Split {
  kind: ThreadKind;
  /** Oldest first. */
  messages: SplitMessage[];
}

export interface SplitOptions {
  /** The user ticked "This is a thread": blank lines separate messages. */
  plain?: boolean;
  /** File name of an uploaded document; a long one with no thread structure is split into parts. */
  document?: string;
}

interface Line {
  start: number;
  end: number;
}

function lines(text: string): Line[] {
  const out: Line[] = [];
  let s = 0;
  for (let i = 0; i <= text.length; i++) {
    if (i === text.length || text[i] === "\n") {
      out.push({ start: s, end: i > s && text[i - 1] === "\r" ? i - 1 : i });
      s = i + 1;
    }
  }
  return out;
}

/** Shrinks [start, end) past surrounding whitespace and direction marks. */
function trim(text: string, start: number, end: number): [number, number] {
  const ws = /[\s‎‏]/;
  while (start < end && ws.test(text[start])) start++;
  while (end > start && ws.test(text[end - 1])) end--;
  return [start, end];
}

function message(text: string, sender: string | null, time: string | null, start: number, end: number, blank: Line[] = []): SplitMessage | null {
  [start, end] = trim(text, start, end);
  if (end <= start) return null;
  const chars = text.slice(start, end).split("");
  for (const b of blank) for (let i = Math.max(b.start, start); i < Math.min(b.end, end); i++) if (chars[i - start] !== "\n") chars[i - start] = " ";
  const body = chars.join("");
  return body.trim() ? { sender, time, start, end, body } : null;
}

// ---------------------------------------------------------------- WhatsApp

// Exports differ by phone and locale: dd/mm/yy or mm/dd/yy (never parsed), optional seconds, 12- or 24-hour,
// and a plain space, U+202F or U+00A0 before AM/PM.
const DATE = String.raw`\d{1,4}[/.-]\d{1,2}[/.-]\d{2,4}`;
const TIME = String.raw`\d{1,2}[:.]\d{2}(?:[:.]\d{2})?(?:[   ]?[ap]\.?\s?m\.?)?`;
const WA_BRACKET = new RegExp(String.raw`^‎?\[${DATE},?\s(${TIME})\]\s(?:([^:\n]{1,80}?):\s)?`, "i");
const WA_DASH = new RegExp(String.raw`^‎?${DATE},?\s(${TIME})\s[-–]\s(?:([^:\n]{1,80}?):\s)?`, "i");
const WA_SYSTEM =
  /^(?:<media omitted>|<attached: [^>]*>|this message was deleted|you deleted this message|messages and calls are end-to-end encrypted\b.*|.*\b(?:image|video|audio|sticker|gif|document|contact card) omitted|.*\bjoined using this group's invite link|missed (?:voice|video) call|null)$/i;

function splitWhatsApp(text: string): SplitMessage[] {
  const out: SplitMessage[] = [];
  let cur: { sender: string | null; time: string; start: number; end: number } | null = null;
  const flush = () => {
    const m = cur && cur.sender ? message(text, cur.sender, cur.time, cur.start, cur.end) : null;
    if (m && !WA_SYSTEM.test(m.body.replace(/[‎‏]/g, "").trim())) out.push(m);
    cur = null;
  };
  for (const l of lines(text)) {
    const s = text.slice(l.start, l.end);
    const m = WA_BRACKET.exec(s) ?? WA_DASH.exec(s);
    if (m) {
      flush();
      // A header with no "Name:" is a system line (Android: encryption notice, "X joined …").
      cur = { sender: m[2]?.trim() ?? null, time: m[1], start: l.start + m[0].length, end: l.end };
    } else if (cur) cur.end = l.end; // a continuation line of a multi-line message
  }
  flush();
  return out;
}

// ---------------------------------------------------------------- Email

const QUOTE_PREFIX = /^(?:[ \t]*>)+[ \t]?/;
const FROM = /^From:\s*(.+)$/i;
const HEADER_KEY = /^(?:Sent|Date|To|Cc|Bcc|Subject|Reply-To):\s*(.*)$/i;
const ORIGINAL = /^-{2,}\s*(?:Original Message|Forwarded message)\s*-{2,}$/i;
// "On Tue, 15 Dec 2026 at 17:42, Dev Patel <dev@x.com> wrote:" and the US form "… at 5:00 PM Dev Patel <…> wrote:".
// The date ends at the first time (else at a year), so the name is what follows it.
const WROTE = /^On\s(.+?\d{1,2}[:.]\d{2}(?:\s?[ap]\.?m\.?)?|.+?\d{4})[,\s]\s*(.+?)\s*(?:<[^>\n]*>)?\s*wrote:\s*$/i;

const senderName = (v: string) => v.replace(/<[^>]*>/g, "").replace(/["']/g, "").trim() || v.trim();
const normLine = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

interface ELine extends Line {
  depth: number;
  /** Where the line's own text starts, after any "> " markers. */
  cs: number;
  content: string;
}

interface Block {
  sender: string | null;
  time: string | null;
  depth: number;
  /** Index of the first body line. */
  from: number;
  /** Index after the last body line. */
  to: number;
}

function splitEmail(text: string): SplitMessage[] {
  const ls: ELine[] = lines(text).map((l) => {
    const raw = text.slice(l.start, l.end);
    const pre = QUOTE_PREFIX.exec(raw)?.[0] ?? "";
    return { ...l, depth: (pre.match(/>/g) ?? []).length, cs: l.start + pre.length, content: raw.slice(pre.length).trim() };
  });

  // Headers start messages: an Outlook From/Sent/To/Subject block, or an "On … wrote:" line (its message is one quote level deeper).
  // Each message runs from the end of its header to the start of the next header.
  const heads: (Block & { at: number })[] = [];
  const noise = new Set<number>();
  for (let i = 0; i < ls.length; i++) {
    const c = ls[i].content;
    if (ORIGINAL.test(c)) noise.add(i);
    const w = WROTE.exec(c);
    if (w) {
      heads.push({ sender: senderName(w[2]), time: w[1].trim(), depth: ls[i].depth + 1, at: i, from: i + 1, to: 0 });
      continue;
    }
    const f = FROM.exec(c);
    // Word documents put a blank line after every paragraph, so header lines may be separated by blank lines.
    const next = (k: number) => {
      while (k < ls.length && !ls[k].content) k++;
      return k;
    };
    if (!f || !HEADER_KEY.test(ls[next(i + 1)]?.content ?? "")) continue;
    let end = i + 1;
    let time: string | null = null;
    for (let j = next(i + 1); j < ls.length && HEADER_KEY.test(ls[j].content); j = next(j + 1)) {
      if (/^(?:sent|date):/i.test(ls[j].content)) time = HEADER_KEY.exec(ls[j].content)![1].trim() || null;
      end = j + 1;
    }
    heads.push({ sender: senderName(f[1]), time, depth: ls[i].depth, at: i, from: end, to: 0 });
    i = end - 1;
  }
  if (!heads.length) return [];
  // Text above the first header is the newest message (the reply being read); its sender is unknown.
  const all: Block[] = [{ sender: null, time: null, depth: 0, from: 0, to: heads[0].at }, ...heads.map((h, k) => ({ ...h, to: heads[k + 1]?.at ?? ls.length }))];

  // A message's own words are its lines at its own quote depth. Deeper lines are quotes: dropped when they repeat
  // another message's own words; a trailing quote with no "On … wrote:" header becomes its own (sender-unknown) message.
  const ownText = all.map((b) => normLine(ls.slice(b.from, b.to).filter((l, k) => l.depth === b.depth && !noise.has(b.from + k)).map((l) => l.content).join(" ")));
  const isDup = (l: ELine, self: number) => ownText.some((t, k) => k !== self && t.includes(normLine(l.content)));

  const out: SplitMessage[] = [];
  all.forEach((b, k) => {
    const range = ls.slice(b.from, b.to);
    const lastOwn = range.map((l) => l.depth === b.depth && !!l.content).lastIndexOf(true);
    const tail = range.slice(lastOwn + 1).filter((l) => l.content);
    const orphan = tail.length > 0 && tail.every((l) => l.depth > b.depth) && !tail.every((l) => isDup(l, k));
    const body = orphan ? range.slice(0, lastOwn + 1) : range;
    const blank: Line[] = body.map((l, j) => (l.depth !== b.depth || noise.has(b.from + j) ? l : { start: l.start, end: l.cs })); // whole quoted lines, or just the "> " markers
    const own = body.length ? message(text, b.sender, b.time, body[0].start, body.at(-1)!.end, blank) : null;
    if (own) out.push(own);
    if (orphan) {
      const m = message(text, null, null, tail[0].start, tail.at(-1)!.end, tail.map((l) => ({ start: l.start, end: l.cs })));
      if (m) out.push(m);
    }
  });
  // Email clients put the newest message on top; messages are numbered oldest first.
  return out.reverse();
}

// ---------------------------------------------------------------- Plain and documents

function paragraphs(text: string): Line[] {
  const out: Line[] = [];
  const re = /\n[ \t\r]*\n/g;
  let s = 0;
  for (let m = re.exec(text); ; m = re.exec(text)) {
    const e = m ? m.index : text.length;
    const [a, b] = trim(text, s, e);
    if (b > a) out.push({ start: a, end: b });
    if (!m) break;
    s = m.index + m[0].length;
  }
  return out;
}

function splitPlain(text: string): SplitMessage[] {
  return paragraphs(text).map((p) => message(text, null, null, p.start, p.end)!);
}

/** Cuts [start, end) into pieces of at most MAX_INPUT characters, at the last space or line break that fits. */
export function chunks(text: string, start: number, end: number): Line[] {
  const out: Line[] = [];
  let s = start;
  while (end - s > MAX_INPUT) {
    const cut = Math.max(text.lastIndexOf(" ", s + MAX_INPUT), text.lastIndexOf("\n", s + MAX_INPUT));
    const e = cut > s ? cut : s + MAX_INPUT;
    out.push({ start: s, end: e });
    s = e;
  }
  out.push({ start: s, end });
  return out;
}

/** Packs paragraphs into parts of at most MAX_INPUT characters (a longer paragraph is cut at a space). */
function splitDocument(text: string, name: string): SplitMessage[] {
  const parts: Line[] = [];
  for (const p of paragraphs(text)) {
    for (const piece of chunks(text, p.start, p.end)) {
      const last = parts.at(-1);
      if (last && piece.end - last.start <= MAX_INPUT) last.end = piece.end;
      else parts.push({ ...piece });
    }
  }
  return parts.map((p, i) => message(text, `Part ${i + 1} · ${name}`, null, p.start, p.end)).filter((m): m is SplitMessage => !!m);
}

/**
 * Splits a pasted thread or document into messages. Returns null for a plain single message, which then goes
 * through the original single-request pipeline unchanged.
 * WhatsApp and email are recognised from their headers, even a single message: otherwise its timestamp or
 * "Sent:" date would be read as a deadline. Blank-line threads only when the user says so.
 */
export function splitThread(text: string, opts: SplitOptions = {}): Split | null {
  const wa = splitWhatsApp(text);
  if (wa.length >= 1) return { kind: "whatsapp", messages: wa };
  const email = splitEmail(text);
  if (email.length >= 1) return { kind: "email", messages: email };
  if (opts.plain) {
    const plain = splitPlain(text);
    if (plain.length >= 2) return { kind: "plain", messages: plain };
  }
  if (opts.document && text.length > MAX_INPUT) return { kind: "document", messages: splitDocument(text, opts.document) };
  return null;
}
