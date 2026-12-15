import type { Quote } from "../types";

/**
 * Normalises text for matching while keeping a map back to original offsets.
 * Lower-cases, unifies curly quotes and dashes, and collapses whitespace runs.
 */
export function normalizeWithMap(s: string): { norm: string; map: number[] } {
  let norm = "";
  const map: number[] = [];
  let prevSpace = false;
  for (let i = 0; i < s.length; i++) {
    let ch = s[i];
    if (/[‘’‛′`]/.test(ch)) ch = "'";
    else if (/[“”‟″]/.test(ch)) ch = '"';
    else if (/[‐-―−]/.test(ch)) ch = "-";
    if (/\s/.test(ch)) {
      if (prevSpace) continue;
      ch = " ";
      prevSpace = true;
    } else {
      prevSpace = false;
    }
    norm += ch.toLowerCase();
    map.push(i);
  }
  return { norm, map };
}

const normalize = (s: string) => normalizeWithMap(s).norm.trim().replace(/^["'“”‘’]+|["'“”‘’.,;:!?]+$/g, "");

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  let cur = new Array<number>(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    [prev, cur] = [cur, prev];
  }
  return prev[b.length];
}

export const similarity = (a: string, b: string) => 1 - levenshtein(a, b) / Math.max(a.length, b.length, 1);

export interface VerifyResult {
  quote: Quote | null;
  method: "exact" | "fuzzy" | "none";
  score: number;
}

export const FUZZY_THRESHOLD = 0.9;
const MAX_QUOTE = 300;

/**
 * Finds a claimed quote inside the original text and returns its real span.
 * Exact (normalised) match first; otherwise a fuzzy match ≥ 0.90 is snapped
 * to the actual words in the original. Anything weaker is rejected.
 */
export function verifyQuote(original: string, claimed: string): VerifyResult {
  const q = normalize(claimed ?? "");
  if (q.length < 2 || q.length > MAX_QUOTE) return { quote: null, method: "none", score: 0 };

  const { norm, map } = normalizeWithMap(original);
  const idx = norm.indexOf(q);
  if (idx >= 0) {
    // Require word boundaries so "app" doesn't verify inside "happy".
    const before = norm[idx - 1];
    const after = norm[idx + q.length];
    const boundaryOk = (!before || !/[\p{L}\p{N}]/u.test(before)) && (!after || !/[\p{L}\p{N}]/u.test(after));
    if (boundaryOk) {
      const start = map[idx];
      const end = map[idx + q.length - 1] + 1;
      return { quote: trimQuote({ text: original.slice(start, end), start, end }), method: "exact", score: 1 };
    }
  }

  // Fuzzy: compare against word-aligned windows of similar length.
  const starts: number[] = [];
  const ends: number[] = [];
  for (let i = 0; i < norm.length; i++) {
    const isWord = /[\p{L}\p{N}]/u.test(norm[i]);
    if (isWord && (i === 0 || !/[\p{L}\p{N}]/u.test(norm[i - 1]))) starts.push(i);
    if (isWord && (i === norm.length - 1 || !/[\p{L}\p{N}]/u.test(norm[i + 1]))) ends.push(i + 1);
  }
  const lo = Math.floor(q.length * 0.75);
  const hi = Math.ceil(q.length * 1.25);
  let best = { score: 0, s: -1, e: -1 };
  for (const s of starts) {
    for (const e of ends) {
      if (e <= s) continue;
      const len = e - s;
      if (len < lo) continue;
      if (len > hi) break;
      const score = similarity(norm.slice(s, e), q);
      if (score > best.score) best = { score, s, e };
    }
  }
  if (best.score >= FUZZY_THRESHOLD) {
    const start = map[best.s];
    const end = map[best.e - 1] + 1;
    return { quote: trimQuote({ text: original.slice(start, end), start, end }), method: "fuzzy", score: best.score };
  }
  return { quote: null, method: "none", score: best.score };
}

/**
 * Strips surrounding whitespace and , . ; : from a verified quote ("₹80,000, " → "₹80,000"); the offsets move
 * with the text, so it still matches the original exactly. A quote that is only punctuation is left as it is.
 */
export function trimQuote(q: Quote): Quote {
  const lead = /^[\s,.;:]*/.exec(q.text)![0].length;
  const tail = /[\s,.;:]*$/.exec(q.text)![0].length;
  if (lead + tail >= q.text.length) return q;
  return { text: q.text.slice(lead, q.text.length - tail), start: q.start + lead, end: q.end - tail };
}
