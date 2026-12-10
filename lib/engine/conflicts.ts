import type { DimensionId } from "../types";

export interface ConflictPair {
  a: string[];
  b: string[];
  dimension: DimensionId;
  question: (a: string, b: string) => string;
}

// Wording that pulls in opposite directions. When both sides appear,
// we ask ONE question that settles the trade-off instead of two separate ones.
export const CONFLICT_PAIRS: ConflictPair[] = [
  {
    a: ["simple", "simpler", "basic", "minimal", "minimalist", "simple sa", "chhota sa", "chota sa", "small"],
    b: ["premium", "luxury", "luxurious", "full-fledged", "full fledged", "everything", "all the features", "thoda premium", "sab kuch", "high-end"],
    dimension: 2,
    question: (a, b) =>
      `You asked for something “${a}” but also “${b}”. Which matters more for the first version, and what does each mean to you?`,
  },
  {
    a: ["cheap", "low budget", "affordable", "tight budget", "limited budget", "sasta", "kam mein", "minimal cost"],
    b: ["asap", "urgent", "urgently", "immediately", "jaldi", "turant", "quickly", "right away", "kal tak", "rush"],
    dimension: 7,
    question: (a, b) =>
      `You mentioned “${a}” and “${b}”. Rush timelines usually cost more: can the budget stretch for the deadline, or can the date move?`,
  },
  {
    a: ["one page", "one-page", "single page", "single-page", "just a landing page", "just a page"],
    b: ["login", "log in", "sign in", "payments", "payment", "online ordering", "ordering", "booking", "admin panel", "dashboard", "user accounts", "membership", "checkout", "cart"],
    dimension: 3,
    question: (a, b) =>
      `You described it as “${a}” but it also needs “${b}”. Is this a single page, or a small web app with those features?`,
  },
  {
    a: ["quick", "quickly", "small job", "small task", "jaldi"],
    b: ["custom design", "from scratch", "fully custom", "unique design", "bespoke"],
    dimension: 5,
    question: (a, b) =>
      `You'd like it “${a}” but also “${b}”. Should we use a ready template to save time, or build a fully custom design?`,
  },
];
