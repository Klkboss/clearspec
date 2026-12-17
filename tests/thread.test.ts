import { describe, expect, it } from "vitest";
import { analyze, MAX_INPUT } from "../lib/analyze";
import { analyzeInput, checkInput, isAck, MAX_MESSAGES, MAX_THREAD } from "../lib/thread/analyze";
import { splitThread } from "../lib/thread/split";
import { maskNames, maskPII } from "../lib/pii";
import { rankQuestions, readiness } from "../lib/compose/assemble";
import { composeBrief, fieldText } from "../lib/compose/brief";
import { applyReply } from "../lib/compose/resolve";
import type { AnalysisResult } from "../lib/types";

const N = " "; // narrow no-break space before AM/PM (iOS and newer Android exports)
const senders = (t: string, o = {}) => splitThread(t, o)?.messages.map((m) => [m.sender, m.time, m.body.trim()]);
const facts = (r: AnalysisResult) => r.points.filter((p) => p.label !== "missing");
const byQuote = (r: AnalysisResult, text: string) => facts(r).find((p) => p.quote?.text.includes(text));

describe("splitting: WhatsApp exports", () => {
  it("iOS bracket format: dd/mm/yy, seconds, U+202F before PM", () => {
    const t = `[14/12/26, 9:58:10${N}PM] Priya Sharma: Need a website\n[14/12/26, 10:02:05${N}PM] Rahul: Sure`;
    expect(senders(t)).toEqual([
      ["Priya Sharma", `9:58:10${N}PM`, "Need a website"],
      ["Rahul", `10:02:05${N}PM`, "Sure"],
    ]);
  });

  it("Android dash format: mm/dd/yy and U+00A0 before PM", () => {
    const t = "12/14/26, 7:02 PM - Daniel Ortiz: Shopify store please\n12/14/26, 7:05 PM - You: Great";
    expect(senders(t)).toEqual([
      ["Daniel Ortiz", "7:02 PM", "Shopify store please"],
      ["You", "7:05 PM", "Great"],
    ]);
  });

  it("24-hour time with and without seconds, 4-digit years, plain space before AM", () => {
    expect(senders("15/12/2026, 14:05 - Meera: logo\n15/12/2026, 14:09 - Arjun (Designer): ok")!.map((m) => m.slice(0, 2))).toEqual([
      ["Meera", "14:05"],
      ["Arjun (Designer)", "14:09"],
    ]);
    expect(senders("[15/12/26, 18:40:12] Kunal: a\n[12/15/26, 11:02 AM] Sara: b")!.map((m) => m[1])).toEqual(["18:40:12", "11:02 AM"]);
  });

  it("keeps continuation lines in the message they belong to", () => {
    const t = "12/09/26, 18:31 - Farah: We need a sales dashboard\nconnected to Google Sheets\n12/09/26, 18:40 - Farah: Deadline in 3 weeks";
    expect(senders(t)![0][2]).toBe("We need a sales dashboard\nconnected to Google Sheets");
  });

  it.each([
    ["the iOS encryption notice (sent as the chat name)", `[14/12/26, 9:58:10${N}PM] Priya: ‎Messages and calls are end-to-end encrypted. No one outside of this chat, not even WhatsApp, can read or listen to them.`],
    ["the Android encryption notice (no sender)", "12/14/26, 7:00 PM - Messages and calls are end-to-end encrypted. No one outside of this chat, not even WhatsApp, can read or listen to them. Tap to learn more."],
    ["<Media omitted>", "12/14/26, 7:02 PM - Priya: <Media omitted>"],
    ["a deleted message", "12/14/26, 7:06 PM - Priya: This message was deleted"],
    ["image omitted (iOS, with U+200E marks)", `‎[14/12/26, 10:03:30${N}PM] Priya: ‎image omitted`],
    ["a group invite join", "12/10/26, 4:01 PM - Lisa joined using this group's invite link"],
  ])("skips %s", (_, line) => {
    const t = `12/14/26, 7:01 PM - Priya: Need a website\n${line}\n12/14/26, 7:09 PM - Rahul: Sure`;
    expect(senders(t)!.map((m) => m[0])).toEqual(["Priya", "Rahul"]);
  });
});

describe("splitting: email", () => {
  const outlook = [
    "From: Ritu <ritu@x.example>", "Sent: Tuesday, 15 December 2026 9:02 AM", "To: Neel <neel@x.example>", "Subject: RE: site", "",
    "The budget is now ₹80,000, not ₹60,000.", "", "> We need a website. Budget ₹60,000.", "",
    "From: Neel <neel@x.example>", "Sent: Monday, 14 December 2026 4:10 PM", "To: Ritu <ritu@x.example>", "Subject: RE: site", "",
    "Should I add a blog?", "",
    "From: Ritu <ritu@x.example>", "Sent: Monday, 14 December 2026 11:20 AM", "To: Neel <neel@x.example>", "Subject: site", "",
    "We need a website. Budget ₹60,000.",
  ].join("\n");

  it("Outlook header blocks pasted newest first are numbered oldest first", () => {
    expect(senders(outlook)!.map((m) => m.slice(0, 2))).toEqual([
      ["Ritu", "Monday, 14 December 2026 11:20 AM"],
      ["Neel", "Monday, 14 December 2026 4:10 PM"],
      ["Ritu", "Tuesday, 15 December 2026 9:02 AM"],
    ]);
  });

  it("drops a '>' line that repeats another message, keeping offsets (blanked, same length)", () => {
    const m = splitThread(outlook)!.messages[2];
    expect(m.body).not.toContain("We need a website");
    expect(m.body.length).toBe(m.end - m.start);
  });

  it("header lines separated by blank lines (Word documents) still parse", () => {
    expect(senders(outlook.replace(/\n/g, "\n\n"))!.map((m) => m[0])).toEqual(["Ritu", "Neel", "Ritu"]);
  });

  it("Gmail 'On … wrote:' chains: quotes that are the only copy become messages", () => {
    const t = [
      "Sounds good, go ahead with 8 screens.",
      "",
      "On Tue, 15 Dec 2026 at 17:42, Dev Patel <dev@x.example> wrote:",
      "> I'd estimate 8 screens. Does that work?",
      ">",
      "> On Tue, 15 Dec 2026 at 10:05, Aisha Rahman <aisha@x.example> wrote:",
      ">> We need an iOS app. Budget $6,000.",
    ].join("\n");
    expect(senders(t)).toEqual([
      ["Aisha Rahman", "Tue, 15 Dec 2026 at 10:05", "We need an iOS app. Budget $6,000."],
      ["Dev Patel", "Tue, 15 Dec 2026 at 17:42", "I'd estimate 8 screens. Does that work?"],
      [null, null, "Sounds good, go ahead with 8 screens."],
    ]);
  });

  it("the US form 'On Mon, Dec 14, 2026 at 5:00 PM Name <mail> wrote:' gives the name", () => {
    const t = "Yes please.\n\nOn Mon, Dec 14, 2026 at 5:00 PM John Smith <j@x.example> wrote:\n> Logo in blue?";
    expect(senders(t)!.map((m) => m.slice(0, 2))).toEqual([
      ["John Smith", "Mon, Dec 14, 2026 at 5:00 PM"],
      [null, null],
    ]);
  });

  it("a trailing quote with no header and no other copy becomes its own sender-unknown message", () => {
    const t = "From: Ritu <r@x.example>\nSubject: Re: site\n\nYes, go ahead.\n\n> Shall I use WordPress?\n\nFrom: Neel <n@x.example>\nSubject: site\n\nHi Ritu";
    expect(senders(t)).toEqual([
      ["Neel", null, "Hi Ritu"],
      [null, null, "Shall I use WordPress?"],
      ["Ritu", null, "Yes, go ahead."],
    ]);
  });
});

describe("splitting: plain threads, documents and single messages", () => {
  const plain = "Need a portfolio website.\n\nAlso add a contact page.\n\nDeadline 10 March 2027.";

  it("blank-line threads need the toggle", () => {
    expect(splitThread(plain)).toBeNull();
    expect(splitThread(plain, { plain: true })!.messages.map((m) => m.body)).toEqual(["Need a portfolio website.", "Also add a contact page.", "Deadline 10 March 2027."]);
  });

  it("a single plain message is not a thread, and runs exactly the old pipeline", async () => {
    for (const t of ["Build a modern website quickly", "Need a website.\n\nBudget ₹40,000."]) {
      expect(splitThread(t)).toBeNull();
      const { elapsedMs: _a, ...a } = await analyzeInput(t);
      const { elapsedMs: _b, ...b } = await analyze(t);
      expect(a).toEqual(b);
    }
  });

  it("one WhatsApp line or one email is a one-message thread, so its timestamp or Sent date is not a deadline", async () => {
    const one = [
      "[12/15/26, 11:02 AM] Sara: Need an app",
      "12/15/26, 10:00 AM - Priya: Need a website for my bakery by 1 March 2027",
      "From: Priya Sharma <priya@x.com>\nSent: Monday, 14 December 2026 11:20 AM\nTo: me\nSubject: Website\n\nNeed a website for my bakery.",
    ];
    const deadlines = [[], ["1 March 2027"], []];
    for (const [i, t] of one.entries()) {
      expect(splitThread(t)!.messages).toHaveLength(1);
      const r = await analyzeInput(t);
      expect(r.points.filter((p) => p.dimension === 6 && p.label === "confirmed").map((p) => p.quote?.text)).toEqual(deadlines[i]);
    }
  });

  it("a long document with no thread structure is split into parts of at most MAX_INPUT characters", () => {
    const para = "The clinic needs a clear call to action on every page for visitors on phones. ".repeat(10);
    const doc = Array.from({ length: 8 }, () => para).join("\n\n");
    const parts = splitThread(doc, { document: "brief.pdf" })!;
    expect(parts.kind).toBe("document");
    expect(parts.messages.length).toBeGreaterThan(1);
    expect(parts.messages.map((m) => m.sender)).toEqual(parts.messages.map((_, i) => `Part ${i + 1} · brief.pdf`));
    for (const m of parts.messages) expect(m.end - m.start).toBeLessThanOrEqual(MAX_INPUT);
    expect(splitThread("Short brief, budget ₹40,000.", { document: "brief.pdf" })).toBeNull();
  });
});

describe("provenance", () => {
  const t = `[14/12/26, 9:58:10${N}PM] Priya: Hi, I need a website for my yoga studio\n[14/12/26, 9:58:41${N}PM] Priya: Budget ₹30,000, deadline 20 January 2027`;

  it("every point names its message, and its quote is exact in both the thread and the message", async () => {
    const r = await analyzeInput(t);
    const msgs = r.thread!.messages;
    expect(facts(r).length).toBeGreaterThanOrEqual(3);
    for (const p of facts(r)) {
      const m = msgs[p.message! - 1];
      expect(r.original.slice(p.quote!.start, p.quote!.end)).toBe(p.quote!.text);
      expect(p.quote!.start).toBeGreaterThanOrEqual(m.start);
      expect(p.quote!.end).toBeLessThanOrEqual(m.end);
      const body = splitThread(t)!.messages[p.message! - 1].body;
      expect(body.slice(p.quote!.start - m.start, p.quote!.end - m.start)).toBe(p.quote!.text);
    }
    expect(byQuote(r, "website")!.message).toBe(1);
    expect(byQuote(r, "₹30,000")!.message).toBe(2);
    expect(byQuote(r, "20 January 2027")!.message).toBe(2);
  });

  it("ONE AI call per thread; each quote is verified only inside the message it names; provider messages never give facts", async () => {
    const calls: { n: number; fromClient: boolean; text: string }[][] = [];
    const wa2 = `12/15/26, 10:00 AM - Priya: Need a website for my yoga studio\n12/15/26, 10:01 AM - Rahul: I suggest a blog too\n12/15/26, 10:02 AM - Priya: Budget ₹30,000`;
    const r = await analyzeInput(wa2, {}, {
      proposeThread: async (msgs) => {
        calls.push(msgs);
        return [
          { message: 1, dimension: 8, label: "confirmed", claim: "Audience: yoga students", quote: "yoga studio" },
          { message: 3, dimension: 8, label: "confirmed", claim: "Audience: yoga", quote: "yoga studio" }, // not in message 3
          { message: 2, dimension: 3, label: "confirmed", claim: "Feature: blog", quote: "a blog" }, // provider
        ];
      },
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].map((m) => [m.n, m.fromClient])).toEqual([[1, true], [2, false], [3, true]]);
    expect(facts(r).filter((p) => p.quote!.text === "yoga studio").map((p) => p.message)).toEqual([1]);
    expect(byQuote(r, "blog")).toBeUndefined();
    expect(r.discarded.map((d) => d.reason).join(" ")).toMatch(/message 2, which is not the client's/);
    expect(r.discarded).toHaveLength(2);
    expect(r.mode).toBe("full");
  });

  it("when the one thread call fails, the whole thread falls back to rules, still verified", async () => {
    const r = await analyzeInput(t, {}, { proposeThread: async () => Promise.reject(new Error("the AI service is busy (rate limit reached)")) });
    expect(r.mode).toBe("rules-only");
    expect(r.fallbackReason).toMatch(/rate limit reached.*rules-only/);
    expect(byQuote(r, "₹30,000")!.message).toBe(2);
  });

  it("a client message over 4,000 characters is read in parts, nothing is cut off, offsets stay exact", async () => {
    const filler = "We run classes every day and love our community. ".repeat(90); // ~4,500 characters
    const long = `12/15/26, 10:00 AM - Rahul: Hi, what do you need?\n12/15/26, 10:01 AM - Priya: Need a website. ${filler}Budget ₹45,000 and deadline 20 January 2027.`;
    expect(checkInput(long)).toBeNull();
    const r = await analyzeInput(long, { client: "Priya" });
    const budget = byQuote(r, "₹45,000")!;
    expect(budget.message).toBe(2);
    expect(budget.part).toBe(2);
    expect(long.slice(budget.quote!.start, budget.quote!.end)).toBe("₹45,000");
    expect(byQuote(r, "20 January 2027")!.part).toBe(2);
    expect(byQuote(r, "website")!.part).toBe(1);
  });
});

describe("quote trimming", () => {
  it("strips trailing ', ' and '.' from verified quotes in every mode; offsets still match", async () => {
    const text = "Budget is now ₹80,000, not ₹60,000. Deadline 20 January 2027.";
    for (const r of [
      await analyze(text),
      await analyze(text, { propose: async () => [{ dimension: 6, label: "confirmed", claim: "Deadline", quote: "20 January 2027." }] }),
    ]) {
      for (const p of facts(r)) {
        expect(p.quote!.text).toBe(text.slice(p.quote!.start, p.quote!.end));
        expect(p.quote!.text).not.toMatch(/^[\s,.;:]|[\s,.;:]$/);
      }
      expect(byQuote(r, "₹80,000")!.quote!.text).toBe("₹80,000");
      expect(byQuote(r, "₹80,000")!.claim).toBe("Budget: ₹80,000");
    }
  });
});

const wa = (...msgs: [string, string][]) => msgs.map(([who, text], i) => `12/15/26, 10:${String(i).padStart(2, "0")} AM - ${who}: ${text}`).join("\n");

describe("supersession", () => {
  it("a correction replaces the earlier count; the spec uses the latest value", async () => {
    const r = await analyzeInput(wa(["Priya", "Need a website, 3 pages"], ["Rahul", "Ok"], ["Priya", "Actually make it 5 pages, not 3"]));
    const old = byQuote(r, "3 pages")!;
    const now = byQuote(r, "5 pages")!;
    expect(old.label).toBe("superseded");
    expect(old.supersededBy).toBe(now.id);
    expect(old.why).toMatch(/Replaced in message 3/);
    expect(now.label).toBe("confirmed");
    expect(fieldText(composeBrief(r.points).find((f) => f.dimension === 2)!)).toBe("5 pages");
  });

  it("dates compare with their month: 1 June then 1 July is a change, not a restatement", async () => {
    const r = await analyzeInput(wa(["Priya", "Website, deadline 1 June 2027"], ["Priya", "Sorry, deadline 1 July 2027"]));
    expect(byQuote(r, "1 June 2027")).toMatchObject({ label: "superseded", supersededBy: byQuote(r, "1 July 2027")!.id });
  });

  it("a different budget in a later message replaces the earlier one, and the ruled-out amount is not a fact", async () => {
    const r = await analyzeInput(wa(["Ritu", "Website for our NGO. Budget ₹60,000"], ["Ritu", "Budget is now ₹80,000, not ₹60,000"]));
    const budget = facts(r).filter((p) => p.dimension === 7);
    expect(budget.map((p) => [p.message, p.label])).toEqual([
      [1, "superseded"],
      [2, "confirmed"],
    ]);
    expect(fieldText(composeBrief(r.points).find((f) => f.dimension === 7)!)).toMatch(/80,000/);
  });

  it("a later deadline replaces an earlier one; a vague earlier deadline is answered by a later date", async () => {
    const r = await analyzeInput(wa(["Tom", "Booking website, need it ASAP"], ["Tom", "Go live by 15 January 2027"], ["Tom", "Change the go-live to 1 February 2027"]));
    const d = facts(r).filter((p) => p.dimension === 6);
    expect(d.map((p) => [p.quote!.text, p.label])).toEqual([
      ["ASAP", "superseded"],
      ["15 January 2027", "superseded"],
      ["1 February 2027", "confirmed"],
    ]);
  });

  it("list additions do not supersede: new pages and features are added", async () => {
    const r = await analyzeInput(wa(["Anjali", "Website with a home page and an about page"], ["Anjali", "Also add a contact page and online booking"]));
    expect(facts(r).filter((p) => p.label === "superseded")).toEqual([]);
    expect(byQuote(r, "about page")!.label).toBe("confirmed");
    expect(byQuote(r, "contact page")!.label).toBe("confirmed");
  });

  it("a correction that names the old value replaces it in a list dimension too", async () => {
    const r = await analyzeInput(wa(["Sam", "We need a website for our gym"], ["Sam", "Actually make it an app instead of a website"]));
    const types = facts(r).filter((p) => p.dimension === 1);
    expect(types.map((p) => [p.message, p.quote!.text, p.label])).toEqual([
      [1, "website", "superseded"],
      [2, "app", "confirmed"],
    ]);
  });

  it("repeating the same value changes nothing", async () => {
    const r = await analyzeInput(wa(["Priya", "Budget ₹30,000"], ["Priya", "As I said, budget ₹30,000"]));
    expect(facts(r).filter((p) => p.dimension === 7).map((p) => p.label)).toEqual(["confirmed", "confirmed"]);
  });

  it("a later hedge does not supersede: both become Unclear, linked, with one question", async () => {
    const r = await analyzeInput(wa(["Daniel", "Launch date is 20 January 2027"], ["Daniel", "Hmm, maybe 15 February 2027, not sure yet"]));
    const first = byQuote(r, "20 January 2027")!;
    const later = byQuote(r, "15 February 2027")!;
    expect([first.label, later.label]).toEqual(["unclear", "unclear"]);
    expect(first.conflictWith).toBe(later.id);
    expect(readiness(r.points)).toBe(0);
    expect(rankQuestions(r.points).find((q) => q.dimension === 6)!.text).toMatch(/20 January 2027.*15 February 2027/);
  });

  it("superseded points are not open questions, brief values or Resolve targets", async () => {
    const r = await analyzeInput(wa(["Priya", "Website, 3 pages"], ["Priya", "Actually 5 pages"]));
    const old = byQuote(r, "3 pages")!;
    expect(rankQuestions(r.points).flatMap((q) => q.pointIds)).not.toContain(old.id);
    expect(composeBrief(r.points).find((f) => f.dimension === 2)!.openPointIds).not.toContain(old.id);
    const reply = await analyze("We need 7 pages.");
    expect(applyReply(r.points, reply).points.find((p) => p.id === old.id)!.label).toBe("superseded");
  });
});

describe("client and provider messages", () => {
  it("only the client's messages give facts; the client can be changed", async () => {
    const t = wa(["Sara", "Can you build an app for my clinic?"], ["Vikram", "I'd suggest Flutter, around $2,500"], ["Sara", "How long would payments take?"]);
    const r = await analyzeInput(t);
    expect(r.thread!.client).toBe("Sara");
    expect(facts(r).some((p) => p.message === 2)).toBe(false);
    const swapped = await analyzeInput(t, { client: "Vikram" });
    expect(facts(swapped).every((p) => p.message === 2)).toBe(true);
  });

  it("the default client is the first sender who is not 'You'", async () => {
    const r = await analyzeInput(wa(["You", "Hi, following up"], ["Farah", "We need a sales dashboard"]));
    expect(r.thread!.client).toBe("Farah");
    expect(r.thread!.messages.map((m) => m.fromClient)).toEqual([false, true]);
  });

  it("an acknowledgement makes the provider's proposal Unclear (never Confirmed), quoting both messages", async () => {
    const r = await analyzeInput(wa(["Meera", "I want a logo"], ["Arjun", "I can do it for ₹15,000, delivered in 10 days"], ["Meera", "ok"]));
    const agreed = facts(r).filter((p) => p.agreedIn);
    expect(agreed.length).toBeGreaterThanOrEqual(2);
    for (const p of agreed) {
      expect(p.label).toBe("unclear");
      expect(p.message).toBe(2);
      expect(p.agreedIn).toBe(3);
      expect(p.ackQuote!.text).toBe("ok");
      expect(p.why).toBe("Agreed in chat, so confirm it in writing.");
    }
    expect(byQuote(r, "₹15,000")!.agreedIn).toBe(3);
    expect(readiness(r.points)).toBe(1); // only "logo"
  });

  it.each(["ok", "Okay!", "yes", "done", "sounds good", "haan", "haan ji", "theek hai 👍", "chalega", "👍🏽"])("'%s' is an acknowledgement", (s) => {
    expect(isAck(s)).toBe(true);
  });

  it.each(["haan, payment gateway bhi chahiye", "Yes we own the domain", "ok but 5 pages", "How long?"])("'%s' is not just an acknowledgement", (s) => {
    expect(isAck(s)).toBe(false);
  });

  it("a provider message with no acknowledgement gives no facts", async () => {
    const r = await analyzeInput(wa(["Meera", "I want a logo"], ["Arjun", "I'll also set up WordPress hosting for ₹5,000"], ["Meera", "Colours: pastel pink"]));
    expect(facts(r).filter((p) => p.message === 2)).toEqual([]);
  });
});

describe("cross-message conflicts and documents", () => {
  it("clashing wishes in different client messages are flagged", async () => {
    const r = await analyzeInput(wa(["Priya", "We need a simple website"], ["Priya", "It should look premium"]));
    expect(facts(r).some((p) => p.claim.startsWith("Conflicting") && /simple|premium/.test(p.claim))).toBe(true);
  });

  it("document parts that disagree on a single value are both Unclear and linked; nothing is superseded", async () => {
    const filler = "Every page needs a clear call to action for visitors on phones and tablets. ".repeat(30);
    const doc = `Website for a dental clinic. Budget Rs 40,000.\n\n${filler}\n\n${filler}\n\nFinal note: Budget Rs 55,000.`;
    const r = await analyzeInput(doc, { document: "brief.pdf" });
    expect(r.thread!.kind).toBe("document");
    const budget = facts(r).filter((p) => p.dimension === 7);
    expect(budget.map((p) => p.label)).toEqual(["unclear", "unclear"]);
    expect(budget[0].conflictWith).toBe(budget[1].id);
    expect(budget[1].conflictWith).toBe(budget[0].id);
    expect(facts(r).filter((p) => p.label === "superseded")).toEqual([]);
  });
});

describe("masking and limits", () => {
  it("sender names become roles everywhere, and the thread still parses with the client's new name", async () => {
    const t = `[14/12/26, 9:58:10${N}PM] Priya Sharma: Hi Rahul, need a website. Mail priya@x.example\n[14/12/26, 9:59:00${N}PM] Rahul: Sure Priya`;
    const n = maskNames(t, ["Priya Sharma", "Rahul"], "Priya Sharma");
    const masked = maskPII(n.text).text;
    expect(masked).not.toMatch(/Priya|Rahul|@/);
    expect(n.client).toBe("Client");
    const r = await analyzeInput(masked, { client: n.client });
    expect(r.thread!.messages.map((m) => [m.sender, m.fromClient])).toEqual([
      ["Client", true],
      ["Person 2", false],
    ]);
  });

  it("'You' stays, and a first name shared by two senders is not replaced on its own", () => {
    const n = maskNames("You: hi Amit. Amit Shah: hi. Amit Rao: hello", ["You", "Amit Shah", "Amit Rao"], "Amit Shah");
    expect(n.text).toBe("You: hi Amit. Client: hi. Person 2: hello");
  });

  it("limits: single requests 4,000 characters, threads 20,000 characters and 40 messages", () => {
    expect(checkInput("x".repeat(MAX_INPUT + 1))).toMatch(/limited to 4000/);
    expect(checkInput("x".repeat(MAX_THREAD + 1))).toMatch(/20000/);
    const many = wa(...Array.from({ length: MAX_MESSAGES + 1 }, (_, i) => ["Priya", `message ${i}`] as [string, string]));
    expect(checkInput(many)).toMatch(/40 messages/);
    expect(checkInput(wa(["Priya", "a"], ["Rahul", "b"]))).toBeNull();
  });
});

