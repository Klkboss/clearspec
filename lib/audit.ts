import type { AuditItem, AuditLabel, AuditResult, DimensionId, DiscardedPoint, Point, Quote } from "./types";
import { analyze, MAX_INPUT } from "./analyze";
import { runRules, UNCERTAINTY } from "./engine/rules";
import { DATE_RE, MONEY_RE, dropOverlaps, findAll, phraseRegex, type Span } from "./engine/patterns";
import { trimQuote, verifyQuote } from "./verify/verify";

/**
 * Brief Audit: checks a brief written by someone else (a colleague, an agency template, ChatGPT)
 * line by line against the client's request. Same firewall as the analysis: a line is Supported or
 * Contradicted only with a quote that code found in the request; everything else is Assumed.
 * Pure apart from the optional `propose` call, so the API route, the browser fallback and the eval share it.
 */

export const MAX_BRIEF = 8000;
export const MAX_ITEMS = 60;

// ---------------------------------------------------------------------------
// Splitting
// ---------------------------------------------------------------------------

export interface BriefLine {
  start: number;
  end: number;
  text: string;
  kind: AuditItem["kind"];
  /** A table's header row (the row above |---|). */
  header?: boolean;
}

const SEPARATOR_RE = /^\|?[\s:|-]*-[\s:|-]*\|?$/; // |---|:--| or a --- rule
const MARKER_RE = /^(?:(#{1,6})|[-*•+]|\d{1,2}[.)])\s+/;
const ABBREV_RE = /(?:^|[^\p{L}])(?:rs|e\.g|i\.e|etc|mr|mrs|ms|dr|no|vs|approx|incl)$/iu;

/** Splits a brief into headings, bullets, table rows and (in prose) sentences, with offsets into the brief. */
export function splitBrief(brief: string): BriefLine[] {
  const out: BriefLine[] = [];
  const push = (from: number, to: number, kind: BriefLine["kind"], header?: boolean) => {
    const raw = brief.slice(from, to);
    const s = from + (raw.length - raw.trimStart().length);
    const e = to - (raw.length - raw.trimEnd().length);
    if (e > s) out.push({ start: s, end: e, text: brief.slice(s, e), kind, ...(header ? { header } : {}) });
  };
  const lines = brief.split("\n");
  let pos = 0;
  lines.forEach((line, i) => {
    const lineStart = pos;
    pos += line.length + 1;
    const t = line.trim();
    if (!t || SEPARATOR_RE.test(t)) return;
    const s = lineStart + (line.length - line.trimStart().length);
    const e = s + t.length;

    if (t.startsWith("|")) {
      const lead = t.length - t.replace(/^\|\s*/, "").length;
      const tail = t.length - t.replace(/\s*\|$/, "").length;
      const next = lines.slice(i + 1).find((l) => l.trim());
      return push(s + lead, e - tail, "row", !!next && SEPARATOR_RE.test(next.trim()));
    }
    const m = MARKER_RE.exec(t);
    if (m) return push(s + m[0].length, e, m[1] ? "heading" : "bullet");

    // Prose: one item per sentence. "Rs. 35,000" and "e.g." don't end a sentence.
    let from = 0;
    for (const b of t.matchAll(/[.!?]+(?=\s+\S)/g)) {
      if (ABBREV_RE.test(t.slice(from, b.index))) continue;
      const end = b.index + b[0].length;
      push(s + from, s + end, "sentence");
      from = end;
    }
    push(s + from, e, "sentence");
  });
  return out;
}

// ---------------------------------------------------------------------------
// Typed values: counts, money, dates and durations, compared by value
// ---------------------------------------------------------------------------

type Kind = "count" | "money" | "date" | "duration";
interface Val {
  kind: Kind;
  span: Span;
  lo: number;
  hi: number;
  /** Count unit ("page"), money currency ("INR", "" if unknown). */
  unit: string;
  year?: number;
  /** A deadline ("by", "before", "deadline") or a duration: earlier or shorter is consistent with it. */
  bound: boolean;
}

const WORD_NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, twenty: 20 };
const NUM = "(\\d+(?:\\s*(?:-|–|to)\\s*\\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty)";
const UNITS = "(pages?|screens?|sections?|collections?|products?|blog posts?|posts?|templates?|banners?|slides?|episodes?|videos?|concepts?|logos?|revisions?)";
const COUNT_A = new RegExp(`(?<![\\d,.])\\b${NUM}\\s+(?:(?!per\\b)[a-z-]+\\s+)?${UNITS}\\b`, "gi"); // "4 edited episodes"
const COUNT_B = new RegExp(`\\b${UNITS}\\s*[:|]\\s*${NUM}\\b`, "gi"); // "Pages: 6"
const DUR_RE = new RegExp(`(?<![\\d,.])\\b${NUM}\\s*-?\\s*(days?|weeks?|months?|din|hafte|hafta|mahine|mahina)\\b`, "gi");
const DAYS: Record<string, number> = { day: 1, din: 1, week: 7, hafte: 7, hafta: 7, month: 30, mahine: 30, mahina: 30 };
const MULT: Record<string, number> = { k: 1e3, thousand: 1e3, l: 1e5, lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, cr: 1e7, crore: 1e7 };
const RANGE_TAIL = /^\s*(?:-|–|—|to)\s*(?:₹|rs\.?|\$)?\s?\d[\d,]*(?:\.\d+)?\s?(?:k|thousand|lakhs?|lacs?|cr|crore)?\b/i;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const BOUND_BEFORE = /\b(?:by|before|till|until|latest|deadline|due|later than)\b\W*$/i;
const BOUND_AFTER = /^\s*(?:tak|se pehle|ke pehle)\b/i;

const span = (text: string, start: number, end: number): Span => {
  while (end > start && /\s/.test(text[end - 1])) end--;
  return { start, end, text: text.slice(start, end) };
};
function range(n: string): [number, number] {
  const parts = n.toLowerCase().split(/\s*[-–]\s*|\s+to\s+/).map((p) => WORD_NUM[p] ?? Number(p));
  return [Math.min(...parts), Math.max(...parts)];
}
function amount(s: string): number {
  const m = /(\d[\d,]*(?:\.\d+)?)\s?(k|thousand|lakhs?|lacs?|l|cr|crore)?\b/i.exec(s);
  return m ? parseFloat(m[1].replace(/,/g, "")) * (MULT[(m[2] ?? "").toLowerCase()] ?? 1) : NaN;
}
const currency = (s: string) =>
  /₹|\brs\b|\binr\b|rupees/i.test(s) ? "INR" : /\$|\busd\b/i.test(s) ? "USD" : s.includes("€") ? "EUR" : s.includes("£") ? "GBP" : "";

function dateOf(s: string): { md: number; year?: number } | null {
  const num = /(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/.exec(s); // Indian order: day first
  if (num) {
    const y = Number(num[3]);
    return { md: Number(num[2]) * 100 + Number(num[1]), year: y < 100 ? 2000 + y : y };
  }
  const mon = MONTHS.findIndex((m) => new RegExp(`\\b${m}`, "i").test(s));
  const day = /\b(\d{1,2})(?:st|nd|rd|th)?\b/.exec(s);
  const year = /\b(\d{4})\b/.exec(s);
  return mon < 0 || !day ? null : { md: (mon + 1) * 100 + Number(day[1]), year: year ? Number(year[1]) : undefined };
}
// A missing year is taken from the other date.
const dateCmp = (a: Val, b: Val) => ((a.year ?? b.year ?? 0) * 1e4 + a.lo) - ((b.year ?? a.year ?? 0) * 1e4 + b.lo);

function valuesIn(text: string): Val[] {
  const out: Val[] = [];
  const count = (m: RegExpMatchArray, n: string, u: string) => {
    const [lo, hi] = range(n);
    out.push({ kind: "count", span: span(text, m.index!, m.index! + m[0].length), lo, hi, unit: u.toLowerCase().split(/\s+/).pop()!.replace(/s$/, ""), bound: false });
  };
  for (const m of text.matchAll(COUNT_A)) count(m, m[1], m[2]);
  for (const m of text.matchAll(COUNT_B)) count(m, m[2], m[1]);

  for (const s of dropOverlaps(findAll(MONEY_RE, text))) {
    const tail = RANGE_TAIL.exec(text.slice(s.end));
    const sp = span(text, s.start, s.end + (tail ? tail[0].length : 0));
    const a = amount(s.text);
    const b = tail ? amount(tail[0]) : a;
    if (!Number.isNaN(a)) out.push({ kind: "money", span: sp, lo: Math.min(a, b), hi: Math.max(a, b), unit: currency(sp.text), bound: false });
  }

  for (const s of dropOverlaps(findAll(DATE_RE, text))) {
    const d = dateOf(s.text);
    const bound = BOUND_BEFORE.test(text.slice(Math.max(0, s.start - 25), s.start)) || BOUND_AFTER.test(text.slice(s.end));
    if (d) out.push({ kind: "date", span: s, lo: d.md, hi: d.md, unit: "", year: d.year, bound });
  }

  for (const m of text.matchAll(DUR_RE)) {
    const [lo, hi] = range(m[1]);
    const per = DAYS[m[2].toLowerCase().replace(/s$/, "")] ?? DAYS[m[2].toLowerCase()];
    out.push({ kind: "duration", span: span(text, m.index!, m.index! + m[0].length), lo: lo * per, hi: hi * per, unit: "", bound: true });
  }
  return dropOverlaps(out.map((v) => ({ ...v, start: v.span.start, end: v.span.end }))) as (Val & Span)[];
}

const KIND_DIM: Record<Kind, DimensionId> = { count: 2, money: 7, date: 6, duration: 6 };

/** Compares one brief value with the request's values of the same kind (and unit or currency). */
function compareValue(b: Val, req: Val[]): { status: "supported" | "contradicted" | "none"; r?: Val } {
  const same = req.filter(
    (r) => r.kind === b.kind && (b.kind !== "count" || r.unit === b.unit) && (b.kind !== "money" || !r.unit || !b.unit || r.unit === b.unit),
  );
  if (!same.length) return { status: "none" };
  if (b.kind === "date") {
    const exact = same.find((r) => dateCmp(b, r) === 0);
    if (exact) return { status: "supported", r: exact };
    const bounds = same.filter((r) => r.bound);
    // "by 20 January": an earlier date keeps the promise, a later one breaks it.
    const ok = bounds.find((r) => dateCmp(b, r) <= 0);
    if (ok) return { status: "supported", r: ok };
    return bounds.length ? { status: "contradicted", r: bounds[0] } : { status: "none" };
  }
  if (b.kind === "duration") {
    const ok = same.find((r) => b.hi <= r.hi);
    return ok ? { status: "supported", r: ok } : { status: "contradicted", r: same[0] };
  }
  const ok = same.find((r) => b.lo >= r.lo && b.hi <= r.hi);
  return ok ? { status: "supported", r: ok } : { status: "contradicted", r: same[0] };
}

// ---------------------------------------------------------------------------
// Named facts: tools you'd pick only one of, negation and hedges in the request
// ---------------------------------------------------------------------------

/** Tools a project uses only one of; the value is the canonical name (WooCommerce runs on WordPress). */
const EXCLUSIVE: Record<string, string>[] = [
  { shopify: "shopify", wordpress: "wordpress", woocommerce: "wordpress", wix: "wix", webflow: "webflow", squarespace: "squarespace" },
  { "power bi": "power bi", tableau: "tableau", looker: "looker" },
];
const NEG_RE = phraseRegex(["not", "no", "don't", "don’t", "dont", "do not", "doesn't", "won't", "without", "never", "nahi", "nahin", "mat"]);
const HEDGE_RE = phraseRegex(UNCERTAINTY);
const CLAUSE_RE = /[.!?\n;]|,(?!\d)|\s(?:but|however|lekin|par)\s/gi;

/** The clause of the request around a span: where a "not" or a "maybe" applies. */
function clauseAround(text: string, s: { start: number; end: number }): Quote {
  let from = 0;
  let to = text.length;
  for (const b of findAll(CLAUSE_RE, text)) {
    if (b.end <= s.start) from = b.end;
    else if (b.start >= s.end) {
      to = b.start;
      break;
    }
  }
  const raw = text.slice(from, to);
  const start = from + (raw.length - raw.trimStart().length);
  const end = to - (raw.length - raw.trimEnd().length);
  return { text: text.slice(start, end), start, end };
}
/** Every clause of the text, trimmed. */
function clauses(text: string): Quote[] {
  const cuts = [0, ...findAll(CLAUSE_RE, text).flatMap((b) => [b.start, b.end]), text.length];
  const out: Quote[] = [];
  for (let i = 0; i < cuts.length; i += 2) {
    const q = clauseAround(text, { start: cuts[i], end: cuts[i] });
    if (q.end > q.start && !out.some((o) => o.start === q.start)) out.push(q);
  }
  return out;
}
const hedgeIn = (q: Quote) => findAll(HEDGE_RE, q.text)[0]?.text;
const negated = (q: Quote) => !hedgeIn(q) && findAll(NEG_RE, q.text).length > 0;

// ---------------------------------------------------------------------------
// Content words: a line can't be Supported if most of its words aren't in the request
// ---------------------------------------------------------------------------

const STOP = new Set(
  (
    "a an the and or of for to in on at by with from via per as into is are was be been will would should shall can could must may might do does " +
    "it its this that these those there here we our us you your they their them i my me all any each every also etc up out about over than then so not no " +
    "ka ki ke se mein me hai hain ho ko aur bhi ek ye wo " +
    // brief section words and filler
    "client clients project brief scope overview summary timeline budget deliverables deliverable feature features functionality pages page content " +
    "design notes note details detail item items requirements requirement goals goal objectives objective proposal next steps assumptions technical " +
    "tech stack platform platforms hosting launch date dates payments payment products product rate pricing price cost costs delivery deliver delivered " +
    "built show shows display allow allows let lets enable enables ensure use using plan plans has have had " +
    "go live included include includes including need needs needed want wants wanted require required requires provide provided deadline audience " +
    "background introduction context misc other milestones milestone"
  ).split(" "),
);
const words = (s: string) => (s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length > 1 && !STOP.has(w));
const stem = (w: string) => w.replace(/(?:es|s)$/, "");
export const SUPPORT_COVERAGE = 0.75;
/** A word is in the request if its stem is, or one stem (4+ letters) starts the other: "ordering" / "order". */
function coveredBy(stems: Set<string>, w: string): boolean {
  const s = stem(w);
  return stems.has(s) || (s.length >= 4 && [...stems].some((r) => r.length >= 4 && (r.startsWith(s) || s.startsWith(r))));
}
const uniq = (qs: Quote[]) => qs.filter((q, i) => qs.findIndex((o) => o.start === q.start && o.end === q.end) === i);

// ---------------------------------------------------------------------------
// Labelling one line with rules
// ---------------------------------------------------------------------------

interface Ctx {
  request: string;
  points: Point[];
  values: Val[];
  stems: Set<string>;
}

interface Fact {
  span: Span;
  dimension: DimensionId;
  /** Counts, money, dates, durations, platforms and vague words: the AI can't upgrade a line where one of these is unsupported. */
  hard: boolean;
  status: "supported" | "contradicted" | "none";
  quote?: Quote;
  hedge?: string;
}

/**
 * Where the value starts after a field label: "Budget: ₹45,000", "Budget | Rs. 40,000". Labels count only for
 * values they qualify ("Pages: 6"); their words are not claims, so "Hosting: …" isn't a hosting fact.
 */
function labelEnd(line: BriefLine): number {
  if (line.kind === "row") {
    const i = line.text.indexOf("|");
    return i < 0 ? 0 : i + 1;
  }
  const m = /^[^:|]{1,30}:\s+/.exec(line.text);
  return m && m[0].trim().split(/\s+/).length <= 3 ? m[0].length : 0;
}

function textFact(ctx: Ctx, s: Span, dimension: DimensionId, hard: boolean): Fact {
  // A "not" anywhere the request says it ("iOS abhi nahi chahiye") contradicts the line.
  for (const occ of findAll(phraseRegex([s.text]), ctx.request)) {
    const clause = clauseAround(ctx.request, occ);
    if (negated(clause)) return { span: s, dimension, hard, status: "contradicted", quote: clause };
  }
  const v = verifyQuote(ctx.request, s.text);
  if (!v.quote) return { span: s, dimension, hard, status: "none" };
  const hedge = hedgeIn(clauseAround(ctx.request, v.quote));
  return hedge ? { span: s, dimension, hard, status: "none", hedge } : { span: s, dimension, hard, status: "supported", quote: v.quote };
}

function factsIn(ctx: Ctx, value: string, from: number): Fact[] {
  const facts: Fact[] = [];
  const taken: Span[] = [];
  const free = (s: Span) => s.start >= from && !taken.some((t) => s.start < t.end && t.start < s.end);

  for (const b of valuesIn(value)) {
    taken.push(b.span);
    const c = compareValue(b, ctx.values);
    // A request value in a hedged clause ("budget maybe 50k") supports nothing.
    const hedge = c.r && c.status === "supported" ? hedgeIn(clauseAround(ctx.request, c.r.span)) : undefined;
    facts.push({
      span: b.span,
      dimension: KIND_DIM[b.kind],
      hard: true,
      status: hedge ? "none" : c.status,
      quote: c.r && !hedge ? { text: c.r.span.text, start: c.r.span.start, end: c.r.span.end } : undefined,
      hedge,
    });
  }

  for (const family of EXCLUSIVE) {
    const re = phraseRegex(Object.keys(family));
    const inReq = findAll(re, ctx.request);
    for (const s of findAll(re, value)) {
      if (!free(s)) continue;
      taken.push(s);
      const name = family[s.text.toLowerCase()];
      const same = inReq.find((r) => family[r.text.toLowerCase()] === name);
      const other = inReq.find((r) => family[r.text.toLowerCase()] !== name);
      if (same) {
        const clause = clauseAround(ctx.request, same);
        const hedge = hedgeIn(clause);
        if (negated(clause)) facts.push({ span: s, dimension: 9, hard: true, status: "contradicted", quote: clause });
        else if (hedge) facts.push({ span: s, dimension: 9, hard: true, status: "none", hedge });
        else facts.push({ span: s, dimension: 9, hard: true, status: "supported", quote: { text: same.text, start: same.start, end: same.end } });
      } else if (other) facts.push({ span: s, dimension: 9, hard: true, status: "contradicted", quote: { text: other.text, start: other.start, end: other.end } });
      else facts.push({ span: s, dimension: 9, hard: true, status: "none" });
    }
  }

  // Everything else the analysis engine recognises: project types, features, platforms, vague words…
  const seen = new Set<string>();
  for (const p of runRules(value)) {
    const q = p.quote!;
    const s = { start: q.start, end: q.end, text: q.text };
    if (!free(s) || seen.has(`${s.start}:${s.end}`)) continue;
    seen.add(`${s.start}:${s.end}`);
    // A vague word the client never used ("modern", "urgent") is a decision, as hard as a number. Ownership
    // wording ("will be provided") is not: it is exactly what a paraphrase of "my nephew will send" restates.
    facts.push(textFact(ctx, s, p.dimension, p.dimension === 9 || (p.label === "unclear" && p.dimension !== 11)));
  }
  for (const f of facts) taken.push(f.span);
  return facts;
}

interface Checked {
  label: AuditLabel | null;
  quotes: Quote[];
  why?: string;
  /** No count, amount, date, duration, platform or vague word in the line goes unsupported. */
  hardOk: boolean;
}

function whyAssumed(ctx: Ctx, f: Fact | undefined, missingWords: string[]): string {
  if (f?.hedge) return `The client wrote “${f.hedge}”, so this isn't decided.`;
  if (f) {
    const related = ctx.points
      .filter((p) => p.dimension === f.dimension && p.quote && p.label !== "missing")
      .sort((a, b) => (a.label === "confirmed" ? 0 : 1) - (b.label === "confirmed" ? 0 : 1))
      .slice(0, 2)
      .map((p) => `“${p.quote!.text}”`);
    if (related.length) return `“${f.span.text}” is not in the request, which only says ${related.join(" and ")}.`;
    return `“${f.span.text}” is not in the request.`;
  }
  return missingWords.length ? `Not in the request: “${missingWords.slice(0, 4).join(" ")}”.` : "Not found in the request.";
}

function checkLine(ctx: Ctx, line: BriefLine): Checked {
  // Bare section titles and table headers are structure, not claims.
  if (line.header || (!words(line.text).length && !valuesIn(line.text).length)) return { label: null, quotes: [], hardOk: true };

  const value = line.text;
  const from = labelEnd(line);
  const facts = factsIn(ctx, value, from);
  const hardOk = facts.every((f) => !f.hard || f.status === "supported");

  const contra = facts.filter((f) => f.status === "contradicted");
  if (contra.length) {
    return { label: "contradicted", quotes: uniq(contra.map((f) => f.quote!)), why: `The request says “${contra[0].quote!.text}”.`, hardOk };
  }

  // Words outside the recognised facts must mostly appear in the request too.
  let rest = value;
  for (const f of facts) rest = rest.slice(0, f.span.start) + " ".repeat(f.span.end - f.span.start) + rest.slice(f.span.end);
  const covered = (w: string) => coveredBy(ctx.stems, w);
  const ws = words(rest.slice(from));
  const missing = ws.filter((w) => !covered(w));
  const coverage = ws.length ? (ws.length - missing.length) / ws.length : 1;

  const unsupported = facts.find((f) => f.status !== "supported");
  const quotes = uniq(facts.filter((f) => f.status === "supported").map((f) => f.quote!));
  if (!unsupported && quotes.length && coverage >= SUPPORT_COVERAGE) return { label: "supported", quotes, hardOk };
  if (!facts.length) {
    // Nothing recognised: a (near-)verbatim copy of the request counts, or a line whose words (two or more)
    // all sit in one clause of the request; that clause is the quote.
    const v = verifyQuote(ctx.request, value.slice(from).replace(/[.!?]+$/, ""));
    if (v.quote && !negated(clauseAround(ctx.request, v.quote))) return { label: "supported", quotes: [v.quote], hardOk };
    const clause = ws.length >= 2 && !missing.length ? clauses(ctx.request).find((c) => ws.every((w) => coveredBy(new Set(words(c.text).map(stem)), w))) : undefined;
    if (clause && !negated(clause) && !hedgeIn(clause)) return { label: "supported", quotes: [clause], hardOk };
  }
  return { label: "assumed", quotes: [], why: whyAssumed(ctx, unsupported, missing), hardOk };
}

// ---------------------------------------------------------------------------
// Ownership: who does the work. A quote can exist ("Content will come from our team") while the brief
// gives the job to the other party ("Written by the agency"); the firewall alone can't see that.
// ---------------------------------------------------------------------------

type Party = "client" | "provider";
/** Supplying or making something, or "by/from <party>": without one of these a line names no one responsible. */
const WORK_RE =
  /\b(?:writ(?:e|es|ten|ing)|wrote|creat(?:e|es|ed|ing)|provid(?:e|es|ed|ing)|suppl(?:y|ies|ied)|send(?:s|ing)?|sent|giv(?:e|es|en|ing)|gave|shar(?:e|es|ed|ing)|prepar(?:e|es|ed|ing)|shoot(?:s|ing)?|shot|handl(?:e|es|ed)|comes?\s+from|dega|degi|denge|dunga|dungi|bhej\w*|likh\w*|kheench\w*|khinch\w*)\b/i;
const AGENT_RE = /\b(?:by|from)\s+(?:the\s+)?(?:our\s+|my\s+|your\s+)?(?:client|customer|us|me|you|agency|developer|freelancer|designer|team|side)\b|\b(?:taraf|side)\s+se\b/i;
// "for us", "to me": who receives it, not who does it.
const BENEFICIARY_RE = /\b(?:for|to|with)\s+(?:us|me)\b/gi;
// The client's own people: "our designer", "my nephew", "client's son".
const REQ_OWN_RE = /\b(?:our|my|hamara|hamare|hamari|humara|humare|humari|mera|mere|meri|apna|apne|apni)\s+(?:own\s+)?[\p{L}-]+/giu;
const BRIEF_OWN_RE = /\b(?:the\s+)?client[’']s\s+[\p{L}-]+/giu;
const REQ_CLIENT_RE =
  /\b(?:we|us|our|ourselves|i|me|my|myself|client|customer|hum|humein|hamein|humne|hamne|hamara|hamare|hamari|humara|humare|humari|main|mai|mera|mere|meri|mujhe|apna|apne|apni)\b/i;
const BRIEF_CLIENT_RE = /\b(?:client|clients|customer|customers)\b/i;
const PROVIDER_NOUN_RE = /\b(?:agency|developers?|dev|freelancer|designers?|copywriter|photographer|vendor|contractor|studio)\b/i;
const REQ_PROVIDER_RE = /\b(?:you|your|yours|yourself|aap|aapka|aapki|aapke|aapko|tum|tumhara)\b/i;
// In the brief, "we" is whoever wrote it: the provider.
const BRIEF_WE_RE = /\b(?:we|us|our|ours|ourselves|in-house|hum|hamari|humari|hamara|humara)\b/i;
// Hindi drops the subject ("content bhej denge"), as does "will send photos": the speaker, the client.
const DROPPED_RE = /\b(?:dega|degi|denge|dunga|dungi|bhej\w*)\b|\bwill\s+(?:send|provide|give|share|write|supply)\b/i;

function partyOf(text: string, pov: "request" | "brief"): Party | null {
  if (!WORK_RE.test(text) && !AGENT_RE.test(text)) return null;
  const t = text.replace(BENEFICIARY_RE, " ");
  const own = pov === "request" ? REQ_OWN_RE : BRIEF_OWN_RE;
  const rest = t.replace(own, " ");
  const client = rest !== t || (pov === "request" ? REQ_CLIENT_RE : BRIEF_CLIENT_RE).test(rest);
  // A brief's "we" yields to a named client; "agency" next to "client" is a real clash, so unsure.
  const provider = PROVIDER_NOUN_RE.test(rest) || (pov === "request" ? REQ_PROVIDER_RE.test(rest) : !client && BRIEF_WE_RE.test(rest));
  if (client !== provider) return client ? "client" : "provider";
  return !client && pov === "request" && DROPPED_RE.test(t) ? "client" : null;
}

const TOPIC_STOP = new Set("come comes coming website websites site store shop team side taraf chahiye liye abhi sirf paas hoga hogi karna karni karo dena wala wali".split(" "));
/** What a text is about, minus parties, work verbs and the client's own people ("photos", "content"). */
function topicsOf(text: string): Set<string> {
  const t = text.replace(REQ_OWN_RE, " ").replace(BRIEF_OWN_RE, " ");
  const isParty = (w: string) => [WORK_RE, REQ_CLIENT_RE, BRIEF_CLIENT_RE, PROVIDER_NOUN_RE, REQ_PROVIDER_RE, BRIEF_WE_RE].some((re) => re.test(w));
  return new Set(
    (t.toLowerCase().match(/\p{L}{4,}/gu) ?? []).filter((w) => (w === "content" || !STOP.has(w)) && !TOPIC_STOP.has(w) && !isParty(w)).map(stem),
  );
}

/**
 * Runs after the AI merge, in every mode. A Supported or Assumed line whose responsible party differs from the
 * request's becomes Contradicted, quoting the request. The request clauses compared are the line's own quotes
 * and every clause about nothing but the line's topics. Any doubt (no party, mixed parties, a hedge or a
 * "not", a request clause that agrees) changes nothing.
 */
export function checkOwnership(request: string, item: AuditItem): AuditItem {
  if ((item.label !== "supported" && item.label !== "assumed") || findAll(NEG_RE, item.text).length) return item;
  const side = partyOf(item.text, "brief");
  if (!side) return item;
  const topics = topicsOf(item.text);
  const related = clauses(request).filter((c) => {
    const t = topicsOf(c.text);
    return t.size > 0 && [...t].every((w) => topics.has(w));
  });
  const named = uniq([...item.quotes.map((q) => clauseAround(request, q)), ...related])
    .filter((c) => !hedgeIn(c) && !negated(c))
    .map((c) => ({ c, p: partyOf(c.text, "request") }))
    .filter((x) => x.p);
  if (!named.length || named.some((x) => x.p === side)) return item;
  const q = named[0].c;
  const who = (p: Party) => (p === "client" ? "the client" : "the agency");
  return { ...item, label: "contradicted", quotes: [q], why: `The brief gives this to ${who(side)}, but the request says “${q.text}” (${who(named[0].p!)}).`, source: "rules" };
}

// ---------------------------------------------------------------------------
// The audit
// ---------------------------------------------------------------------------

/** What the AI proposes for one brief line (1-based among the lines sent). Nothing here is trusted. */
export interface AuditProposal {
  item: number;
  label: AuditLabel;
  quotes: string[];
  why?: string | null;
}

export interface AuditOptions {
  /** Returns AI proposals for the numbered lines. Omit for a rules-only audit. */
  propose?: (request: string, lines: string[]) => Promise<AuditProposal[]>;
}

/**
 * Merges one AI proposal into the rules label.
 *  - Contradicted wins from either side, but the AI needs a verified request quote for it.
 *  - The AI may upgrade Assumed to Supported only with a verified quote, no contradiction from the rules,
 *    and every count, amount, date, duration, platform and vague word in the line supported by the rules.
 *  - The AI may downgrade Supported to Assumed (the cautious direction).
 */
export function mergeProposal(request: string, item: AuditItem, hardOk: boolean, p: AuditProposal | undefined, discarded: DiscardedPoint[]): AuditItem {
  if (!p || item.label === null) return item;
  const verified: Quote[] = [];
  for (const q of p.quotes) {
    const v = verifyQuote(request, q);
    if (v.quote) verified.push(v.quote);
    else discarded.push({ claim: `Line: ${item.text}`, quote: q, reason: `Quote not found in the request (best match ${(v.score * 100).toFixed(0)}%).` });
  }
  const why = p.why?.trim() || undefined;
  if (item.label === "contradicted") return item;
  if (p.label === "contradicted" && verified.length) return { ...item, label: "contradicted", quotes: verified, why: why ?? `The request says “${verified[0].text}”.`, source: "llm" };
  if (p.label === "supported" && item.label === "assumed" && verified.length && hardOk) return { ...item, label: "supported", quotes: verified, why, source: "llm" };
  if (p.label === "assumed" && item.label === "supported") return { ...item, label: "assumed", quotes: [], why: why ?? "Adds a detail the request does not state.", source: "llm" };
  return item;
}

export async function auditBrief(requestIn: string, briefIn: string, opts: AuditOptions = {}): Promise<AuditResult> {
  const t0 = Date.now();
  const request = requestIn.slice(0, MAX_INPUT);
  const brief = briefIn.slice(0, MAX_BRIEF);
  const points = (await analyze(request)).points;
  const ctx: Ctx = { request, points, values: valuesIn(request), stems: new Set(words(request).map(stem)) };

  const lines = splitBrief(brief).slice(0, MAX_ITEMS);
  const checked = lines.map((l) => checkLine(ctx, l));
  let items: AuditItem[] = lines.map((l, i) => ({
    id: `a-${i + 1}`,
    start: l.start,
    end: l.end,
    text: l.text,
    kind: l.kind,
    label: checked[i].label,
    quotes: checked[i].quotes,
    why: checked[i].why,
    source: "rules",
  }));

  let mode: AuditResult["mode"] = "rules-only";
  let fallbackReason: string | undefined = opts.propose ? undefined : "No AI model configured.";
  const discarded: DiscardedPoint[] = [];
  if (opts.propose) {
    try {
      const sent = items.map((it, i) => ({ it, i })).filter(({ it }) => it.label !== null);
      const proposals = await opts.propose(request, sent.map(({ it }) => it.text));
      const byItem = new Map(proposals.map((p) => [p.item, p]));
      const next = [...items];
      sent.forEach(({ it, i }, n) => (next[i] = mergeProposal(request, it, checked[i].hardOk, byItem.get(n + 1), discarded)));
      items = next;
      mode = "full";
    } catch (e) {
      fallbackReason = `AI step skipped: ${(e as Error).message.slice(0, 120)}. Showing the rules-only audit (still fully verified).`;
    }
  }
  // After the merge, so it can overrule an AI Supported too.
  items = items.map((it) => checkOwnership(request, it)).map((it) => ({ ...it, quotes: it.quotes.map(trimQuote) }));

  const counts = { supported: 0, assumed: 0, contradicted: 0 };
  for (const it of items) if (it.label) counts[it.label]++;
  return { request, brief, items, counts, mode, fallbackReason, discarded, elapsedMs: Date.now() - t0 };
}

/** The copyable list for the client: every Contradicted and Assumed line with its reason. */
export function assumptionsText(items: AuditItem[]): string {
  const open = items.filter((i) => i.label === "assumed" || i.label === "contradicted");
  if (!open.length) return "Nothing to confirm: every line of the brief is supported by the request.";
  return [
    "Assumptions to confirm with the client:",
    ...open.map((i) => `- ${i.label === "contradicted" ? "[Conflicts with the request] " : ""}${i.text.replace(/[.!?]+$/, "")}${i.why ? `: ${i.why}` : ""}`),
  ].join("\n");
}
