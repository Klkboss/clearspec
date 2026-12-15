// Deterministic patterns. Each returns spans with exact offsets into the original text.

export interface Span {
  start: number;
  end: number;
  text: string;
}

const MONTH = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";

/** Explicit calendar dates: "15 March 2027", "20th Jan", "March 15, 2027", "15/03/2027". */
export const DATE_RE = new RegExp(
  [
    `\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}\\.?(?:,?\\s+\\d{4})?\\b`,
    `\\b${MONTH}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?\\b`,
    `\\b\\d{1,2}[/.-]\\d{1,2}[/.-]\\d{2,4}\\b`,
  ].join("|"),
  "gi",
);

/** Concrete durations: "in 2 weeks", "within 10 days". */
export const DURATION_RE = /\b(?:in|within)\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:days?|weeks?|months?)\b/gi;

/** Money: "₹25,000", "Rs 40k", "budget 40k", "$500", "2 lakh". */
export const MONEY_RE =
  /(?:₹|\brs\.?|\binr|\$|\busd|€|£)\s?\d[\d,]*(?:\.\d+)?\s?(?:k|lakhs?|lacs?|l|thousand|cr|crore)?\b|\b\d[\d,]*(?:\.\d+)?\s?(?:k|lakhs?|lacs?|thousand|crore)\b(?:\s?(?:rupees|rs|inr))?/gi;

const NUM = "(?:\\d+(?:\\s*(?:-|–|to)\\s*\\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty)";

/** Counted deliverables: "10 pages", "4-5 pages", "3 collections", "50 products", "5 screens". */
export const COUNT_RE = new RegExp(
  `\\b${NUM}\\s+(?:static\\s+|inner\\s+)?(?:pages?|screens?|sections?|collections?|products?|blog posts?|posts?|feature blocks?|blocks?|templates?|banners?|slides?)\\b`,
  "gi",
);

/** Named pages or sections: "menu page", "FAQ section", "contact page". */
export const NAMED_PAGE_RE =
  /\b(?:home|about(?: us)?|contact(?: us)?|menu|pricing|services?|gallery|blog|faq|product|products|checkout|careers|team|portfolio|testimonials?|hero|landing|booking|events?|shop)\s+(?:page|section|screen)s?\b/gi;

export function findAll(re: RegExp, text: string): Span[] {
  const out: Span[] = [];
  const r = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
  let m: RegExpExecArray | null;
  while ((m = r.exec(text)) !== null) {
    if (m[0].length === 0) {
      r.lastIndex++;
      continue;
    }
    // Trailing ", " or "." is not part of the value ("₹80,000, not …" quotes "₹80,000").
    const lead = /^[\s,.;:]*/.exec(m[0])![0].length;
    const tail = /[\s,.;:]*$/.exec(m[0])![0].length;
    if (lead + tail >= m[0].length) out.push({ start: m.index, end: m.index + m[0].length, text: m[0] });
    else out.push({ start: m.index + lead, end: m.index + m[0].length - tail, text: m[0].slice(lead, m[0].length - tail) });
  }
  return out;
}

export const hasMatch = (re: RegExp, text: string) => findAll(re, text).length > 0;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Builds a case-insensitive whole-word regex for a list of phrases (longest first). */
export function phraseRegex(phrases: string[]): RegExp {
  const sorted = [...phrases].sort((a, b) => b.length - a.length).map(escape);
  // Lookarounds instead of \b so phrases ending in punctuation (a.s.a.p) still work.
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${sorted.join("|")})(?![\\p{L}\\p{N}])`, "giu");
}

/** Removes spans that overlap an earlier (kept) span. Input order decides priority. */
export function dropOverlaps<T extends { start: number; end: number }>(spans: T[]): T[] {
  const kept: T[] = [];
  for (const s of spans) {
    if (!kept.some((k) => s.start < k.end && k.start < s.end)) kept.push(s);
  }
  return kept;
}
