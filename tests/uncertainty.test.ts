import { describe, expect, it } from "vitest";
import { analyze, type AnalyzeOptions } from "../lib/analyze";
import { applyReply } from "../lib/compose/resolve";
import { UNCERTAINTY } from "../lib/engine/rules";
import { analyzeInput } from "../lib/thread/analyze";

const dim = async (text: string, d: number, propose?: AnalyzeOptions["propose"]) =>
  (await analyze(text, { propose })).points.filter((p) => p.dimension === d);

describe("uncertainty lexicon", () => {
  it("'Hosting, not sure yet' is Unclear, not Confirmed", async () => {
    const [hosting] = await dim("Need a website for my gym. Hosting, not sure yet.", 10);
    expect(hosting.label).toBe("unclear");
    expect(hosting.quote?.text).toBe("Hosting");
    expect(hosting.why).toContain("not sure yet");
    expect((await dim("Need a website for my gym. Hosting, not sure yet.", 1))[0].label).toBe("confirmed");
  });

  it.each(UNCERTAINTY)("'%s' in the sentence makes the deadline Unclear", async (hedge) => {
    const ps = await dim(`Deadline 10 May 2027, ${hedge}.`, 6);
    expect(ps.length).toBeGreaterThan(0);
    expect(ps.every((p) => p.label === "unclear" && p.why?.includes(hedge))).toBe(true);
  });

  it("only touches points in the same sentence", async () => {
    const text = "Deadline is 10 May 2027. Budget maybe ₹30,000.";
    expect((await dim(text, 6))[0].label).toBe("confirmed");
    expect((await dim(text, 7))[0].label).toBe("unclear");
  });

  it("only touches points in the same clause", async () => {
    // Rules find no deadline point in "Deadline TBD" (no date to quote), so it stays Missing, never Confirmed.
    const text = "Deadline TBD, budget ₹50,000";
    expect((await dim(text, 6)).map((p) => p.label)).toEqual(["missing"]);
    expect((await dim(text, 7))[0].label).toBe("confirmed");

    const dated = "Deadline 10 May 2027 TBD, budget ₹50,000 lekin hosting maybe";
    expect((await dim(dated, 6))[0].label).toBe("unclear");
    expect((await dim(dated, 7))[0].label).toBe("confirmed");
    expect((await dim(dated, 10))[0].label).toBe("unclear");

    // A bare hedge never reaches back into the previous sentence.
    expect((await dim("Payment via Razorpay. Deadline TBD.", 9))[0].label).toBe("confirmed");
  });

  it("catches Hinglish hedges", async () => {
    const [budget] = await dim("Website chahiye. Budget 20k, baad mein batayenge final.", 7);
    expect(budget.label).toBe("unclear");
    expect(budget.why).toContain("baad mein batayenge");
  });

  it("downgrades an AI-proposed Confirmed point too", async () => {
    const text = "Shopify store for candles. Domain TBD.";
    const ps = await dim(text, 10, async () => [{ dimension: 10, label: "confirmed", claim: "Domain: provided", quote: "Domain" }]);
    expect(ps.length).toBeGreaterThan(0);
    expect(ps.every((p) => p.label === "unclear")).toBe(true);
  });

  it("a hedged client reply leaves the point open; a firm one closes it", async () => {
    const before = (await analyze("We need a website for our bakery.")).points;
    const hedged = applyReply(before, await analyze("Hosting, not sure yet."));
    expect(hedged.points.find((p) => p.dimension === 10)!.label).toBe("missing");
    expect(hedged.log.map((e) => e.kind)).toEqual(["open"]);

    const firm = applyReply(before, await analyze("Hosting on Vercel."));
    expect(firm.points.find((p) => p.dimension === 10)!.label).toBe("confirmed");
  });

  it("a hedged value is never Confirmed: one Unclear point with the wider quote (rules + AI)", async () => {
    const text = "Shopify store for sarees. Deadline shayad 10 January 2027, pakka nahi";
    const clause = "Deadline shayad 10 January 2027, pakka nahi";
    const rulesOnly = await dim(text, 6);
    expect(rulesOnly.map((p) => p.label)).toEqual(["unclear"]);
    expect(rulesOnly[0].why).toContain("shayad");

    const ps = await dim(text, 6, async () => [{ dimension: 6, label: "unclear", claim: "Deadline not certain", quote: clause }]);
    expect(ps).toHaveLength(1);
    expect(ps[0]).toMatchObject({ label: "unclear", quote: { text: clause } });
    expect(ps[0].why).toContain("shayad");

    // The AI quoting just the date as Confirmed is downgraded too.
    const conf = await dim(text, 6, async () => [{ dimension: 6, label: "confirmed", claim: "Deadline: 10 Jan 2027", quote: "10 January 2027" }]);
    expect(conf.map((p) => p.label)).toEqual(["unclear"]);
  });

  it("'Hosting' + AI 'Hosting, not sure yet' become one Unclear point", async () => {
    const ps = await dim("Need a website for my gym. Hosting, not sure yet.", 10, async () => [
      { dimension: 10, label: "unclear", claim: "Hosting undecided", quote: "Hosting, not sure yet" },
    ]);
    expect(ps).toHaveLength(1);
    expect(ps[0]).toMatchObject({ label: "unclear", quote: { text: "Hosting, not sure yet" } });
    expect(ps[0].why).toContain("not sure yet");
  });

  it("folding a hedged fact into the AI's doubt does not spread the hedge to the clause before", async () => {
    const text = "Need a booking app for my salon, probably Android only.";
    const propose = async () => [{ dimension: 9 as const, label: "unclear" as const, claim: "Platform undecided", quote: "probably Android only" }];
    expect((await dim(text, 9, propose)).map((p) => [p.label, p.quote?.text])).toEqual([["unclear", "probably Android only"]]);
    expect((await dim(text, 3, propose))[0].label).toBe("confirmed");
    expect((await dim(text, 1, propose))[0].label).toBe("confirmed");
  });

  it.each(["shayad", "pakka nahi", "confirm nahi", "sure nahi", "dekhenge", "probably", "tentatively", "I think", "ideally", "subject to change"])(
    "'%s' makes a page count Unclear",
    async (hedge) => {
      expect((await dim(`Website with 5 pages ${hedge}.`, 2)).map((p) => p.label)).toEqual(["unclear"]);
    },
  );

  it("'around / approx / lagbhag + number' is Unclear for counts and deadlines, Confirmed for a budget", async () => {
    expect((await dim("Website with around 10 pages.", 2))[0].label).toBe("unclear");
    expect((await dim("Website with around 10 pages.", 1))[0].label).toBe("confirmed");
    expect((await dim("Website with lagbhag 10 pages.", 2))[0].label).toBe("unclear");
    expect((await dim("Launch approx. 15 March 2027.", 6))[0].label).toBe("unclear");
    expect((await dim("Launch roughly 15 March 2027.", 6))[0].why).toContain("roughly");
    for (const b of ["Budget around ₹50,000.", "Budget approx 40k.", "Budget lagbhag 2 lakh.", "Around $500 for 4 pages"])
      expect((await dim(b, 7))[0].label, b).toBe("confirmed");
    expect((await dim("Around $500 for 4 pages", 2))[0].label).toBe("confirmed"); // "around" sits on the money, not the count
    // "around" without a number is not a hedge.
    expect((await dim("Website for tourists around Jaipur with 5 pages.", 2))[0].label).toBe("confirmed");
  });

  it("an approximate budget is ONE Confirmed point quoting the approximation, rules-only and with AI", async () => {
    const one = { label: "confirmed", claim: "Budget: about ₹40,000", quote: { text: "around ₹40,000" }, why: "The client gave an approximate figure." };
    const text = "Need a website for my bakery. Budget around ₹40,000.";
    expect(await dim(text, 7)).toMatchObject([one]);
    for (const label of ["unclear", "confirmed"] as const)
      expect(await dim(text, 7, async () => [{ dimension: 7, label, claim: "Budget is approximate", quote: "around ₹40,000" }]), label).toMatchObject([one]);
    for (const [b, quote] of [["Budget approx. 40k", "approx. 40k"], ["Budget lagbhag 2 lakh", "lagbhag 2 lakh"], ["Budget ~₹40,000", "~₹40,000"], ["Budget roughly $500", "roughly $500"]])
      expect(await dim(b, 7), b).toMatchObject([{ label: "confirmed", quote: { text: quote } }]);
    // The approximation word after the amount gives the same single point.
    expect(await dim("Need a website for my bakery. Budget ₹40,000 approx.", 7)).toMatchObject([{ ...one, quote: { text: "₹40,000 approx" } }]);
    expect(
      await dim("Budget ₹40,000 approx.", 7, async () => [{ dimension: 7, label: "unclear", claim: "Approximate", quote: "₹40,000 approx" }]),
    ).toMatchObject([{ ...one, quote: { text: "₹40,000 approx" } }]);
    // A hedge still wins, and approximate deadlines and counts stay Unclear.
    for (const c of ["Website with ~10 pages.", "Website with approx 10 pages.", "Website with ~ 10 pages."])
      expect((await dim(c, 2)).map((p) => p.label), c).toEqual(["unclear"]);
    expect((await dim("Budget maybe around ₹40,000.", 7)).map((p) => p.label)).toEqual(["unclear"]);
    expect((await dim("Around 10 pages, launch around 15 March 2027.", 2))[0].label).toBe("unclear");
    expect((await dim("Around 10 pages, launch around 15 March 2027.", 6))[0].label).toBe("unclear");
  });

  it("thread: an approximate budget is one Confirmed point in its message, with AI too", async () => {
    const t = "Need a website for my cafe with 5 pages\n\nBudget around ₹40,000";
    const d7 = (r: Awaited<ReturnType<typeof analyzeInput>>) => r.points.filter((p) => p.dimension === 7);
    const one = { label: "confirmed", message: 2, claim: "Budget: about ₹40,000", quote: { text: "around ₹40,000" } };
    expect(d7(await analyzeInput(t, { plain: true }))).toMatchObject([one]);
    const ai = await analyzeInput(t, { plain: true }, {
      proposeThread: async () => [{ message: 2, dimension: 7, label: "unclear", claim: "Budget approximate", quote: "around ₹40,000" }],
    });
    expect(d7(ai)).toMatchObject([one]);
  });

  it("thread: a hedged deadline in a later message is one Unclear point, rules-only and with AI", async () => {
    const t = "Need a website for my cafe with 5 pages\n\nDeadline shayad 10 January 2027, pakka nahi";
    const clause = "Deadline shayad 10 January 2027, pakka nahi";
    const d6 = (r: Awaited<ReturnType<typeof analyzeInput>>) => r.points.filter((p) => p.dimension === 6);

    const rules = d6(await analyzeInput(t, { plain: true }));
    expect(rules.map((p) => [p.label, p.message])).toEqual([["unclear", 2]]);

    const ai = d6(
      await analyzeInput(t, { plain: true }, {
        proposeThread: async () => [{ message: 2, dimension: 6, label: "unclear", claim: "Deadline not certain", quote: clause }],
      }),
    );
    expect(ai).toHaveLength(1);
    expect(ai[0]).toMatchObject({ label: "unclear", message: 2, quote: { text: clause } });
    expect(ai[0].why).toContain("shayad");
  });
});
