import { describe, expect, it } from "vitest";
import { analyze, type AnalyzeOptions } from "../lib/analyze";
import { applyReply } from "../lib/compose/resolve";
import { UNCERTAINTY } from "../lib/engine/rules";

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
});
