import type { DimensionId } from "../types";

export type VagueGroup = "time" | "style" | "scope" | "quality" | "money" | "ownership" | "reference";

export interface VagueTerm {
  /** Lower-case phrase as it would appear in text. Matched on word boundaries. */
  term: string;
  group: VagueGroup;
  dimension: DimensionId;
  hinglish?: boolean;
}

interface GroupInfo {
  why: (t: string) => string;
  question: (t: string) => string;
}

export const GROUPS: Record<VagueGroup, GroupInfo> = {
  time: {
    why: (t) => `“${t}” signals urgency but is not a date.`,
    question: (t) => `You mentioned “${t}”. What exact date do you need it live?`,
  },
  style: {
    why: (t) => `“${t}” is a matter of taste with no reference or example.`,
    question: (t) => `When you say “${t}”, could you share 2–3 websites or designs whose look you like?`,
  },
  scope: {
    why: (t) => `“${t}” doesn't say how much is included.`,
    question: (t) => `You said “${t}”. Which pages and features must be in the first version?`,
  },
  quality: {
    why: (t) => `“${t}” has no measurable acceptance criteria.`,
    question: (t) => `How will we both know it is “${t}”? What would you check before accepting it?`,
  },
  money: {
    why: (t) => `“${t}” is not a figure or range.`,
    question: (t) => `You mentioned the budget is “${t}”. Is there a range we should plan around?`,
  },
  ownership: {
    why: (t) => `“${t}” doesn't say exactly who does it or by when.`,
    question: (t) => `About “${t}”: who exactly will handle this, and by when?`,
  },
  reference: {
    why: (t) => `“${t}” points to something else instead of stating the requirement.`,
    question: (t) => `You mentioned “${t}”. Which specific parts of it do you want, and what should be different?`,
  },
};

const t = (term: string, group: VagueGroup, dimension: DimensionId, hinglish = false): VagueTerm => ({
  term,
  group,
  dimension,
  hinglish,
});

export const LEXICON: VagueTerm[] = [
  // ---------- time (deadline) ----------
  ...[
    "asap", "a.s.a.p", "quickly", "quick", "soon", "as soon as possible", "urgent", "urgently", "fast turnaround",
    "short turnaround", "in a few days", "few days", "next week", "next month", "this week", "this month",
    "early next week", "at the earliest", "immediately", "right away", "in no time", "before the launch",
    "before diwali", "before holi", "before christmas", "before new year", "before eid", "before the festival",
    "by end of month", "end of the month", "shortly", "whenever possible", "tight deadline", "rush",
  ].map((x) => t(x, "time", 6)),
  ...["jaldi", "jaldi se", "jitna jaldi ho sake", "turant", "kal tak", "thode din mein", "is hafte", "agle hafte", "abhi ke abhi"].map(
    (x) => t(x, "time", 6, true),
  ),

  // ---------- style (design) ----------
  ...[
    "modern", "clean", "sleek", "premium", "professional", "minimal", "minimalist", "attractive", "eye-catching",
    "eye catching", "stylish", "trendy", "elegant", "beautiful", "nice looking", "good looking", "cool", "fresh",
    "classy", "luxurious", "luxury", "vibrant", "catchy", "aesthetic", "unique", "wow", "stunning", "creative",
  ].map((x) => t(x, "style", 5)),
  ...["accha sa", "achha sa", "sundar", "thoda premium", "classy sa", "ekdum professional", "modern sa", "stylish sa", "mast design"].map(
    (x) => t(x, "style", 5, true),
  ),

  // ---------- scope (deliverables / features) ----------
  ...[
    "simple", "simpler", "basic", "small", "a few pages", "few pages", "some pages", "some features", "standard features",
    "standard", "full-fledged", "full fledged", "complete", "everything", "all the features", "all features",
    "etc", "and so on", "and more", "something", "kind of", "sort of", "whatever is needed", "as required",
    "as needed", "end to end", "end-to-end", "one-stop",
  ].map((x) => t(x, "scope", 2)),
  ...["simple sa", "chhota sa", "chota sa", "thoda sa", "sab kuch", "basic wala", "kuch aisa", "waisa hi"].map((x) =>
    t(x, "scope", 2, true),
  ),

  // ---------- quality (definition of done) ----------
  ...[
    "high quality", "high-quality", "polished", "perfect", "user-friendly", "user friendly", "easy to use",
    "intuitive", "fast", "seamless", "smooth", "robust", "scalable", "secure", "best", "better", "top notch",
    "world class", "world-class", "seo friendly", "seo-friendly", "optimized", "engaging",
  ].map((x) => t(x, "quality", 12)),
  ...["badhiya", "mast", "ekdum perfect", "zabardast", "first class"].map((x) => t(x, "quality", 12, true)),

  // ---------- money (budget) ----------
  ...[
    "flexible", "affordable", "reasonable", "cheap", "low budget", "not too costly", "not too expensive",
    "will discuss", "can discuss", "negotiable", "budget is not an issue", "within budget", "cost-effective",
    "cost effective", "economical", "tight budget", "limited budget", "minimal cost",
  ].map((x) => t(x, "money", 7)),
  ...["budget adjust ho jayega", "adjust ho jayega", "kam mein", "sasta", "dekh lenge", "payment baad mein", "paisa dekh lenge"].map(
    (x) => t(x, "money", 7, true),
  ),

  // ---------- ownership (content / responsibilities) ----------
  ...[
    "we will provide", "we'll provide", "will be provided", "someone will send", "we will send", "handle everything",
    "take care of everything", "you decide", "up to you", "your call", "as you see fit",
  ].map((x) => t(x, "ownership", 11)),
  ...["hum de denge", "bhej denge", "aap dekh lo", "aap dekh lena", "aap samajh lo", "aapki marzi"].map((x) =>
    t(x, "ownership", 11, true),
  ),
];

// Longest terms first so "as soon as possible" wins over "soon".
export const LEXICON_SORTED = [...LEXICON].sort((a, b) => b.term.length - a.term.length);

const VAGUE_TERM_SET = new Set(LEXICON.map((v) => v.term));
export const isVagueTerm = (s: string) => VAGUE_TERM_SET.has(s.toLowerCase().trim());
