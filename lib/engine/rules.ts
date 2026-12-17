import type { DimensionId, Point, Quote } from "../types";
import { DIM } from "../dimensions";
import { GROUPS, LEXICON_SORTED, type VagueTerm } from "./lexicon";
import { CONFLICT_PAIRS } from "./conflicts";
import {
  COUNT_RE,
  DATE_RE,
  DURATION_RE,
  MONEY_RE,
  NAMED_PAGE_RE,
  dropOverlaps,
  findAll,
  hasMatch,
  phraseRegex,
  type Span,
} from "./patterns";

// ---------------------------------------------------------------------------
// Fact vocabularies: explicit, checkable statements. Matching one of these is
// what lets the rules engine mark something Confirmed — always with a quote.
// ---------------------------------------------------------------------------

const PROJECT_TYPES: Record<string, string> = {
  "landing page": "Landing page",
  "one page site": "One-page website",
  "one-page site": "One-page website",
  "web app": "Web app",
  "web application": "Web app",
  "mobile app": "Mobile app",
  "android app": "Android app",
  "ios app": "iOS app",
  app: "App",
  application: "App",
  website: "Website",
  "web site": "Website",
  site: "Website",
  "ecommerce store": "E-commerce store",
  "e-commerce store": "E-commerce store",
  "ecommerce website": "E-commerce website",
  "e-commerce website": "E-commerce website",
  "online store": "Online store",
  "shopify store": "Shopify store",
  store: "Online store",
  "wordpress site": "WordPress website",
  logo: "Logo",
  "brand identity": "Brand identity",
  dashboard: "Dashboard",
  portfolio: "Portfolio",
  "portfolio site": "Portfolio website",
  blog: "Blog",
  chatbot: "Chatbot",
  "chat bot": "Chatbot",
  redesign: "Redesign of an existing product",
  "pricing page text": "Content update",
  "browser extension": "Browser extension",
  "landing pages": "Landing pages",
};

// ---- A part of a bigger project ("an online store … maybe a blog") is a deliverable, not the project type ----
/** Project types that are often one part of a bigger project. Gallery, FAQ and shop sections are never project types. */
const PART_TYPES: Record<string, string> = { blog: "Blog", blogs: "Blog", portfolio: "Portfolio" };
const PART_RE = phraseRegex(Object.keys(PART_TYPES));
const MAIN_RE = phraseRegex(Object.keys(PROJECT_TYPES).filter((k) => !(k in PART_TYPES)));
/** A project-type point that only names a part ("blog", or an AI quote "Yes to the blog"), not a whole project ("Portfolio site"). */
export const isPartType = (p: Point) => p.dimension === 1 && !!p.quote && hasMatch(PART_RE, p.quote.text) && !hasMatch(MAIN_RE, p.quote.text);
/** The same words as a deliverable: "Project type: Blog" → "Deliverable: Blog". */
export const asPart = (p: Point): Point => {
  const word = findAll(PART_RE, p.quote!.text)[0].text.toLowerCase();
  return { ...p, dimension: 2, claim: `Deliverable: ${PART_TYPES[word]}` };
};
/**
 * A blog or portfolio is the project type only when it is the main thing asked for. With another project type in
 * `text` ("An online store … Maybe a blog"), it is a deliverable of that project; "Portfolio website" (the part word right
 * before the project) is still the project. Offsets are in `text`, so a thread passes the whole thread.
 */
export function partsAsDeliverables(points: Point[], text: string): Point[] {
  const mains = points.filter((p) => p.dimension === 1 && p.quote && p.label !== "missing" && !isPartType(p));
  const names = (p: Point, m: Point) => p.quote!.end <= m.quote!.start && /^[\s-]*$/.test(text.slice(p.quote!.end, m.quote!.start));
  return points.map((p) => (isPartType(p) && mains.length && !mains.some((m) => names(p, m)) ? asPart(p) : p));
}

const FEATURES: Record<string, string> = {
  "contact form": "Contact form",
  "signup form": "Signup form",
  "sign-up form": "Signup form",
  "sign up form": "Signup form",
  "enquiry form": "Enquiry form",
  "inquiry form": "Enquiry form",
  login: "Login",
  "log in": "Login",
  "sign in": "Login",
  registration: "User registration",
  "user accounts": "User accounts",
  payments: "Payments",
  payment: "Payments",
  "payment gateway": "Payment gateway",
  "online ordering": "Online ordering",
  "order online": "Online ordering",
  "book classes": "Class booking",
  booking: "Booking",
  "appointment booking": "Appointment booking",
  appointments: "Appointment booking",
  cart: "Shopping cart",
  checkout: "Checkout",
  search: "Search",
  filters: "Filters",
  "live chat": "Live chat",
  "admin panel": "Admin panel",
  "admin dashboard": "Admin panel",
  gallery: "Gallery",
  newsletter: "Newsletter signup",
  reviews: "Reviews",
  testimonials: "Testimonials",
  notifications: "Notifications",
  "push notifications": "Push notifications",
  membership: "Membership",
  "multi-language": "Multi-language support",
  multilingual: "Multi-language support",
  "whatsapp button": "WhatsApp button",
  "whatsapp integration": "WhatsApp integration",
  "google maps": "Map",
  map: "Map",
  "answers customer questions": "Answers customer questions",
  "theme customisation": "Theme customisation",
  "theme customization": "Theme customisation",
  "faq section": "FAQ section",
  "track orders": "Order tracking",
  "order tracking": "Order tracking",
  invoices: "Invoices",
  "charts": "Charts",
  reports: "Reports",
  "export to excel": "Export to Excel",
};

const PLATFORMS: Record<string, string> = {
  android: "Android",
  ios: "iOS",
  iphone: "iOS",
  shopify: "Shopify",
  wordpress: "WordPress",
  wix: "Wix",
  webflow: "Webflow",
  squarespace: "Squarespace",
  react: "React",
  "next.js": "Next.js",
  flutter: "Flutter",
  mailchimp: "Mailchimp",
  excel: "Excel",
  "google sheets": "Google Sheets",
  stripe: "Stripe",
  razorpay: "Razorpay",
  upi: "UPI",
  "power bi": "Power BI",
  tableau: "Tableau",
  figma: "Figma",
  "existing site": "Existing website",
  "existing website": "Existing website",
};

/** How many separate items (project types, features, platforms, pages, counts) `text` names: "Maybe a newsletter, maybe a photo gallery, maybe live chat" names 3. */
export function itemCount(text: string): number {
  const vocab = phraseRegex([...Object.keys(PROJECT_TYPES), ...Object.keys(FEATURES), ...Object.keys(PLATFORMS)]);
  const spans = [...findAll(COUNT_RE, text), ...findAll(NAMED_PAGE_RE, text), ...findAll(vocab, text)];
  return dropOverlaps(spans.sort((a, b) => b.end - b.start - (a.end - a.start))).length;
}

const HOSTING = ["domain", "hosting", "server", "deploy", "deployment", "aws", "vercel", "netlify", "godaddy", "hostinger"];
const DONE = [
  "revision", "revisions", "rounds of revisions", "revision rounds", "handover", "source code", "training",
  "maintenance", "support for", "documentation",
];
const DESIGN = ["brand colours", "brand colors", "brand guidelines", "our logo", "style guide", "figma file", "mockups", "wireframes"];
const AUDIENCE_RE =
  /\b(?:for|our|serve|serving|target(?:ing)?)\s+(?:our\s+|the\s+|local\s+|existing\s+)?(?:customers|members|students|users|clients|patients|visitors|employees|parents|kids|children|tourists|small businesses|businesses|shoppers|buyers|subscribers|readers|gym members|investors)\b/gi;
const CONTENT_RE =
  /\b(?:we|i|i'll|i will|we'll|we will|my [a-z]+|our [a-z]+|client|they)\s+(?:will\s+|can\s+|shall\s+)?(?:provide|send|write|share|supply|give|handle|prepare)\s+(?:all\s+|the\s+|our\s+|its\s+)?(?:[a-z]+\s+){0,2}?(?:photos|images|pictures|text|copy|content|screenshots|logo|videos|product photos|data|menu|descriptions)(?:\s*(?:,|and|&)\s*(?:the\s+|all\s+)?(?:photos|images|pictures|text|copy|content|screenshots|logo|videos|product photos|data|menu|descriptions))*\b/gi;
const CONTENT_RE2 = /\b(?:photos|images|text|copy|content|data|logo)\s+(?:is|are|will be)\s+(?:ready|provided|available|in\s+[a-z]+)\b/gi;
const REFERENCE_RE = /\b(?:like|similar to|same as|inspired by)\s+(?:our competitor\s+|the\s+)?(?:[A-Z][\w-]*(?:\.[a-z]{2,})?|[a-z0-9-]+\.(?:com|in|io|ai|co|org|net))(?:'s)?/g;

// ---------------------------------------------------------------------------

let counter = 0;
const nextId = (prefix: string) => `${prefix}-${++counter}`;
export const resetIds = () => {
  counter = 0;
};

function point(
  dimension: DimensionId,
  label: "confirmed" | "unclear",
  claim: string,
  span: Span,
  extra: Partial<Point> = {},
): Point {
  return {
    id: nextId("r"),
    dimension,
    label,
    claim,
    quote: { text: span.text, start: span.start, end: span.end },
    source: "rules",
    edited: false,
    ...extra,
  };
}

function vocabPoints(text: string, vocab: Record<string, string>, dim: DimensionId, prefix: string): Point[] {
  const spans = dropOverlaps(findAll(phraseRegex(Object.keys(vocab)), text));
  const seen = new Set<string>();
  const out: Point[] = [];
  for (const s of spans) {
    const name = vocab[s.text.toLowerCase()];
    if (!name || seen.has(name)) continue;
    seen.add(name);
    out.push(point(dim, "confirmed", `${prefix}: ${name}`, s));
  }
  return out;
}

export interface VagueHit extends Span {
  term: VagueTerm;
}

/** Finds every vague term, longest match first, without overlaps. */
export function findVagueTerms(text: string): VagueHit[] {
  const hits: VagueHit[] = [];
  for (const term of LEXICON_SORTED) {
    for (const s of findAll(phraseRegex([term.term]), text)) hits.push({ ...s, term });
  }
  hits.sort((a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start);
  return dropOverlaps(hits).sort((a, b) => a.start - b.start);
}

export function runRules(text: string): Point[] {
  const points: Point[] = [];

  // ---- Unclear: vague terms (deterministic, so "ASAP" is always caught) ----
  const vague = findVagueTerms(text);
  const vagueSpans = vague.map((v) => ({ start: v.start, end: v.end }));
  const overlapsVague = (s: Span) => vagueSpans.some((v) => s.start < v.end && v.start < s.end);

  for (const v of vague) {
    const g = GROUPS[v.term.group];
    points.push(
      point(v.term.dimension, "unclear", `${DIM[v.term.dimension].briefField}: “${v.text}” is vague`, v, {
        vagueTerm: v.text,
        why: g.why(v.text) + (v.term.hinglish ? " (Hinglish)" : ""),
        question: g.question(v.text),
      }),
    );
  }

  // References to other products ("like Swiggy", "like xyz.com")
  for (const s of findAll(REFERENCE_RE, text)) {
    points.push(
      point(2, "unclear", `Scope described by reference: “${s.text}”`, s, {
        vagueTerm: s.text,
        why: GROUPS.reference.why(s.text),
        question: GROUPS.reference.question(s.text),
      }),
    );
  }

  // ---- Confirmed: explicit facts ----
  points.push(...vocabPoints(text, PROJECT_TYPES, 1, "Project type"));

  for (const s of dropOverlaps([...findAll(COUNT_RE, text), ...findAll(NAMED_PAGE_RE, text)])) {
    points.push(point(2, "confirmed", `Deliverable: ${s.text}`, s));
  }

  points.push(...vocabPoints(text, FEATURES, 3, "Feature").filter((p) => !overlapsVague(p.quote as Span)));

  for (const s of dropOverlaps([...findAll(CONTENT_RE, text), ...findAll(CONTENT_RE2, text)])) {
    points.push(point(4, "confirmed", `Content: ${s.text}`, s));
  }

  for (const s of dropOverlaps(findAll(phraseRegex(DESIGN), text))) {
    points.push(point(5, "confirmed", `Design input: ${s.text}`, s));
  }

  for (const s of dropOverlaps([...findAll(DATE_RE, text), ...findAll(DURATION_RE, text)])) {
    const hasYear = /\d{4}/.test(s.text) || /\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}/.test(s.text);
    points.push(
      point(6, "confirmed", `Deadline: ${s.text}`, s, hasYear || /^(in|within)/i.test(s.text) ? {} : { why: "Year not stated; assumed to be the next occurrence only after the client confirms." }),
    );
  }

  for (const s of dropOverlaps(findAll(MONEY_RE, text))) {
    // Skip numbers that are really counts or dates ("50 products" never matches MONEY_RE without a unit).
    if (perBefore(text, s.start)) continue; // "1 point per ₹100": a rate's divisor, not a price
    // "around ₹40,000" is still a figure: one Confirmed point quoting the approximation word too.
    // "₹1,500 per episode" is a per-unit price: quoted with its unit, so it never reads as a total.
    const before = APPROX_BEFORE_RE.exec(text.slice(0, s.start))?.[0].length ?? 0;
    const rate = RATE_AFTER_RE.exec(text.slice(s.end))?.[0].length ?? 0;
    const after = before ? 0 : (APPROX_AFTER_RE.exec(text.slice(s.end))?.[0].length ?? 0);
    const [start, end] = [s.start - before, s.end + Math.max(rate, after)];
    const value = text.slice(s.start, s.end + rate);
    if (before || after) points.push(point(7, "confirmed", `Budget: about ${value}`, { start, end, text: text.slice(start, end) }, { why: APPROX_MONEY_WHY }));
    else points.push(point(7, "confirmed", `Budget: ${value}`, { start, end, text: text.slice(start, end) }));
  }

  for (const s of dropOverlaps(findAll(AUDIENCE_RE, text))) {
    points.push(point(8, "confirmed", `Audience: ${s.text.replace(/^(for|our|serve|serving|targeting|target)\s+/i, "")}`, s));
  }

  points.push(...vocabPoints(text, PLATFORMS, 9, "Platform / tech"));

  for (const s of dropOverlaps(findAll(phraseRegex(HOSTING), text))) {
    points.push(point(10, "confirmed", `Hosting/domain mentioned: “${s.text}”`, s));
  }
  for (const s of dropOverlaps(findAll(phraseRegex(DONE), text))) {
    points.push(point(12, "confirmed", `Completion detail: “${s.text}”`, s));
  }

  // ---- Conflicts between wording ----
  const conflicts = findConflicts(text, points);
  // A conflict replaces the plain vague-term point on the same words, so it isn't listed twice.
  const conflictSpans = new Set(conflicts.map((c) => `${c.quote!.start}:${c.quote!.end}`));
  const kept = points.filter((p) => !(p.vagueTerm && p.quote && conflictSpans.has(`${p.quote.start}:${p.quote.end}`)));

  return [...kept, ...conflicts];
}

/** `accept` lets a thread keep only the clashes whose two sides sit in different messages. */
export function findConflicts(text: string, existing: Point[], accept: (a: Span, b: Span) => boolean = () => true): Point[] {
  const out: Point[] = [];
  for (const pair of CONFLICT_PAIRS) {
    const a = findAll(phraseRegex(pair.a), text)[0];
    const b = findAll(phraseRegex(pair.b), text)[0];
    if (!a || !b || (a.start < b.end && b.start < a.end) || !accept(a, b)) continue;
    const bPoint = existing.find((p) => p.quote && p.quote.start === b.start && p.quote.end === b.end);
    const id = nextId("c");
    out.push({
      id,
      dimension: pair.dimension,
      label: "unclear",
      claim: `Conflicting wishes: “${a.text}” vs “${b.text}”`,
      quote: { text: a.text, start: a.start, end: a.end },
      vagueTerm: a.text,
      conflictWith: bPoint?.id,
      why: `“${a.text}” and “${b.text}” pull in opposite directions.`,
      question: pair.question(a.text, b.text),
      source: "rules",
      edited: false,
    });
  }
  return out;
}

/** Phrases that mean the client has not decided yet (English + Hinglish). */
export const UNCERTAINTY = [
  "not sure", "not sure yet", "maybe", "tbd", "to be decided", "will decide", "will let you know", "not decided",
  "might", "probably", "perhaps", "tentative", "tentatively", "i think", "ideally", "hopefully", "subject to change",
  "pata nahi", "dekhte hain", "baad mein batayenge", "abhi decide nahi",
  "shayad", "pakka nahi", "confirm nahi", "sure nahi", "dekhenge",
  "or so", "still checking", "still deciding", "we will see", "we'll see", "might slip", "could be",
];
/** Money right after "per" / "each" / "har" ("1 point per ₹100") is a rate's divisor, never a budget. */
const PER_BEFORE_RE = /(?<![\p{L}\p{N}])(?:per|each|har)\s*$/iu;
export const perBefore = (text: string, start: number) => PER_BEFORE_RE.test(text.slice(Math.max(0, start - 8), start));
/** "per episode", "each", "har page" right after an amount: the amount is a per-unit rate, not a total. */
export const RATE_AFTER_RE = /^\s*(?:(?:per|har)\s+[\p{L}]+|each)(?![\p{L}\p{N}])/iu;
export const RATE_WORD_RE = /(?<![\p{L}\p{N}])(?:per|each|har)(?![\p{L}\p{N}])/iu;

/** Approximation words: a hedge only right before a number, and only for counts and deadlines ("around ₹50,000" is a Confirmed approximate budget). */
export const APPROX = ["around", "approx", "approximately", "roughly", "lagbhag"];
const UNCERTAINTY_RE = phraseRegex(UNCERTAINTY);
/** An approximation word (or "~") right before an amount: "around ₹40,000", "approx. 40k", "~$500". */
const APPROX_BEFORE_RE = new RegExp(`(?:(?<![\\p{L}\\p{N}])(?:${APPROX.join("|")})\\.?|~)\\s*$`, "iu");
/** …or right after it: "₹40,000 approx". */
const APPROX_AFTER_RE = new RegExp(`^\\s*(?:${APPROX.join("|")})(?![\\p{L}\\p{N}])`, "iu");
export const APPROX_MONEY_WHY = "The client gave an approximate figure.";
const APPROX_DIMS = new Set<DimensionId>([2, 6]); // counts and deadlines
const APPROX_RE = new RegExp(
  `(?:${phraseRegex(APPROX).source}|~)(?=\\.?\\s*(?:\\d|(?:one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty)\\b))`,
  "giu",
);
/** Vague words and references ("modern", "like Swiggy") in `text`, offsets in `text`. */
export const vagueWords = (text: string): Span[] => [...findVagueTerms(text), ...findAll(REFERENCE_RE, text)];

/** True when a word that makes `unclear` Unclear (vague word, reference, hedge, approximation) sits on `confirmed`'s words. */
export function triggerOn(unclear: Quote, confirmed: Quote): boolean {
  const t = unclear.text;
  return [...vagueWords(t), ...findAll(UNCERTAINTY_RE, t), ...findAll(APPROX_RE, t)].some(
    (s) => unclear.start + s.start < confirmed.end && confirmed.start < unclear.start + s.end,
  );
}

// Clause breaks; a comma between digits (₹50,000) is not one.
const CLAUSE_BREAK_RE = /[.!?\n;:]|,(?!\d)|\s(?:but|and|lekin|par)\s/gi;

/**
 * Any point whose clause contains an uncertainty phrase becomes Unclear: "Deadline TBD, budget ₹50,000"
 * hedges only the deadline. A hedge in a clause with no Confirmed fact ("Hosting, not sure yet") qualifies
 * the clause before it in the same sentence. "around 10 pages" hedges only the count or date it sits on.
 * Runs on requests and client replies alike.
 */
export function markUncertain(text: string, points: Point[]): Point[] {
  const hedges = findAll(UNCERTAINTY_RE, text);
  // Where the number after each "around" starts.
  const approx = findAll(APPROX_RE, text).map((h) => ({ text: h.text, at: h.end + text.slice(h.end).search(/[^\s.]/) }));
  if (!hedges.length && !approx.length) return points;
  const breaks = findAll(CLAUSE_BREAK_RE, text);
  const clauses = [0, ...breaks.map((b) => b.end)].map((start, i) => ({ start, end: breaks[i]?.start ?? text.length }));
  const overlaps = (p: Point, c: { start: number; end: number }) => !!p.quote && p.quote.start < c.end && c.start < p.quote.end;
  const hedged = new Map<number, string>(); // clause index → hedge text
  for (const h of hedges) {
    let i = clauses.findIndex((c) => h.start >= c.start && h.start < c.end);
    const bare = i > 0 && !points.some((p) => p.label === "confirmed" && overlaps(p, clauses[i]));
    if (bare && !/[.!?\n]/.test(breaks[i - 1].text)) i--; // never reach back across a sentence end
    if (i >= 0 && !hedged.has(i)) hedged.set(i, h.text);
  }
  return points.map((p) => {
    if (!p.quote || p.label === "missing") return p;
    const i = [...hedged.keys()].find((k) => overlaps(p, clauses[k]));
    const a = APPROX_DIMS.has(p.dimension) ? approx.find((h) => p.quote!.start <= h.at && h.at < p.quote!.end) : undefined;
    if (i === undefined && !a) return p;
    const why =
      i !== undefined
        ? `The client wrote “${hedged.get(i)}”, so this is not decided yet.`
        : `The client wrote “${a!.text}”, so this is an estimate, not a fixed value.`;
    return p.label === "confirmed" ? { ...p, label: "unclear", why } : { ...p, why: p.why ?? why };
  });
}
