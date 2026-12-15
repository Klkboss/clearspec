export const SAMPLES: { label: string; text: string }[] = [
  { label: "The brief's example", text: "Build a modern website quickly" },
  {
    label: "Bakery (mixed)",
    text: "Hi! We need a simple website for our bakery with a menu page and online ordering. Should look premium. My nephew will send the photos. Need it before Diwali, budget is flexible.",
  },
  {
    label: "Hinglish",
    text: "Hello bhaiya, hamare gym ke liye website jaldi chahiye, modern sa look, 4-5 pages. Members book classes kar sakein. Budget adjust ho jayega, design aap dekh lo.",
  },
  {
    label: "Well specified",
    text: "Landing page for our app launch on 15 March 2027. Hero section, 3 feature blocks, signup form connected to Mailchimp. We will provide all copy and screenshots. Budget ₹25,000. Two rounds of revisions included.",
  },
];

/** Audit sample: the Bakery request and a ChatGPT-style brief that invents pages, a timeline and extras. */
export const AUDIT_SAMPLE = {
  label: "ChatGPT bakery brief",
  request: SAMPLES[1].text,
  brief: [
    "# Project Brief: Sweet Crumbs Bakery Website",
    "",
    "## Overview",
    "Sweet Crumbs Bakery needs a modern, premium website to showcase its products and take orders online.",
    "",
    "## Scope",
    "- 5 pages: Home, About, Menu, Gallery, Contact",
    "- Online ordering",
    "- Cart, checkout and online payments",
    "- Customer loyalty program",
    "- Mobile-responsive design",
    "",
    "## Timeline",
    "- Delivery in 2 weeks",
    "",
    "## Budget",
    "- Flexible budget",
    "",
    "## Content",
    "- Photos will be provided by the client's nephew",
  ].join("\n"),
};
