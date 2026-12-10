import type { DimensionId, Priority } from "./types";

export interface Dimension {
  id: DimensionId;
  name: string;
  /** Label used as the field name in the brief. */
  briefField: string;
  /** P1 blocks scope or estimate, P2 affects cost/effort, P3 is preference. */
  priority: Priority;
  /** Question asked when nothing in the request covers this dimension. */
  missingQuestion: string;
  /** Short explanation shown on a Missing point. */
  missingWhy: string;
}

export const DIMENSIONS: Dimension[] = [
  {
    id: 1,
    name: "Project type & goal",
    briefField: "Project type",
    priority: 1,
    missingQuestion: "What exactly should we build (website, app, logo, dashboard…), and what is its main goal?",
    missingWhy: "The request does not say what kind of product is needed.",
  },
  {
    id: 2,
    name: "Deliverables (pages / screens / assets)",
    briefField: "Deliverables",
    priority: 1,
    missingQuestion: "Which pages or screens do you need in the first version?",
    missingWhy: "No pages, screens or assets are listed, so effort can't be estimated.",
  },
  {
    id: 3,
    name: "Features & functionality",
    briefField: "Features",
    priority: 1,
    missingQuestion: "What should users be able to do (e.g. contact form, ordering, login, payments)?",
    missingWhy: "No functionality is described.",
  },
  {
    id: 4,
    name: "Content ownership",
    briefField: "Content (copy & images)",
    priority: 2,
    missingQuestion: "Who will provide the text and images, and by when?",
    missingWhy: "It is not stated who supplies the copy and images.",
  },
  {
    id: 5,
    name: "Design / brand direction",
    briefField: "Design direction",
    priority: 3,
    missingQuestion: "Do you have brand colours, a logo, or 2–3 websites whose look you like?",
    missingWhy: "No design references or brand assets are mentioned.",
  },
  {
    id: 6,
    name: "Deadline & milestones",
    briefField: "Deadline",
    priority: 1,
    missingQuestion: "What exact date do you need this live?",
    missingWhy: "No deadline is given.",
  },
  {
    id: 7,
    name: "Budget",
    briefField: "Budget",
    priority: 2,
    missingQuestion: "Is there a budget range we should plan around?",
    missingWhy: "No budget is mentioned.",
  },
  {
    id: 8,
    name: "Target audience",
    briefField: "Audience",
    priority: 3,
    missingQuestion: "Who is the main audience or user?",
    missingWhy: "The intended users are not described.",
  },
  {
    id: 9,
    name: "Platform / tech constraints",
    briefField: "Platform / tech",
    priority: 2,
    missingQuestion: "Any required platform or technology (e.g. WordPress, Shopify, Android/iOS, existing systems)?",
    missingWhy: "No platform or technical constraints are stated.",
  },
  {
    id: 10,
    name: "Hosting, domain & handover",
    briefField: "Hosting & domain",
    priority: 2,
    missingQuestion: "Do you already have a domain and hosting, or should we arrange them?",
    missingWhy: "Hosting, domain and handover are not mentioned.",
  },
  {
    id: 11,
    name: "Responsibilities",
    briefField: "Responsibilities",
    priority: 3,
    missingQuestion: "Who on your side will review and approve the work?",
    missingWhy: "It is not clear who does what on the client side.",
  },
  {
    id: 12,
    name: "Definition of done & revisions",
    briefField: "Definition of done",
    priority: 1,
    missingQuestion: "What counts as done: a live site, files handed over, number of revision rounds?",
    missingWhy: "There is no definition of done or revision limit.",
  },
];

export const DIM = Object.fromEntries(DIMENSIONS.map((d) => [d.id, d])) as Record<DimensionId, Dimension>;
