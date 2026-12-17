import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { auditWithLlm, extractThreadWithLlm, extractWithLlm, type LlmConfig } from "../lib/llm/extract";
import { analyze } from "../lib/analyze";
import { auditBrief } from "../lib/audit";

// A fake OpenAI-compatible provider: the path picks the behaviour.
let server: Server;
let base = "";
let limited = 0;
const shapeCalls: string[] = [];
beforeAll(async () => {
  server = createServer((req, res) => {
    if (req.url?.startsWith("/hang/")) return; // never answers
    if (req.url?.startsWith("/busy-once/") && limited++ === 0) {
      res.writeHead(429, { "Retry-After": "1" });
      return res.end("{}");
    }
    const status = Number(req.url?.split("/")[1]);
    if (status >= 400) {
      res.writeHead(status, { "Content-Type": "application/json" });
      return res.end('{"error":{"message":"internal provider detail"}}');
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    // Valid JSON in the wrong shape (a label that does not exist) until the call is in json_object mode.
    if (req.url?.startsWith("/shape/")) {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        const plain = JSON.parse(body).response_format.type === "json_object";
        shapeCalls.push(plain ? "json_object" : "json_schema");
        const point = { dimension: 2, label: plain ? "confirmed" : "missing", claim: "Deliverables: 12 pages", quote: "12 pages", why: null };
        res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ points: [point] }) } }] }));
      });
      return;
    }
    // A placeholder point with an empty quote, beside a real one.
    if (req.url?.startsWith("/empty/")) {
      const points = [
        { dimension: 1, label: "unclear", claim: "Project type & goal", quote: "", why: "Not stated." },
        { dimension: 2, label: "confirmed", claim: "Deliverables: 12 pages", quote: "12 pages", why: null },
      ];
      return res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ points }) } }] }));
    }
    res.end(JSON.stringify({ choices: [{ message: { content: '{"points":[]}' } }] }));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.closeAllConnections();
  server.close();
});

const cfg = (path: string, timeoutMs = 300): LlmConfig => ({ baseUrl: base + path, apiKey: "", model: "m", timeoutMs });

describe("LLM adapter", () => {
  it("gives up at the deadline and the pipeline falls back to rules-only", async () => {
    const t0 = Date.now();
    await expect(extractWithLlm(cfg("/hang"), "Build a website")).rejects.toThrow("the AI took longer than 0.3 s");
    expect(Date.now() - t0).toBeLessThan(2000);
    const r = await analyze("Build a website", { propose: (t) => extractWithLlm(cfg("/hang"), t) });
    expect(r.mode).toBe("rules-only");
    expect(r.fallbackReason).toMatch(/AI step skipped: the AI took longer/);
  });
  it.each([
    [429, "the AI service is busy (rate limit reached)"],
    [401, "the AI key was rejected"],
    [503, "the AI service had an error (HTTP 503)"],
  ])("explains HTTP %i in plain words without leaking the provider's reply", async (status, msg) => {
    const r = await analyze("Build a website", { propose: (t) => extractWithLlm(cfg(`/${status}`), t) });
    expect(r.mode).toBe("rules-only");
    expect(r.fallbackReason).toContain(msg);
    expect(r.fallbackReason).not.toContain("provider detail");
  });
  it("a thread is one call; a 429 is retried once after Retry-After when the deadline allows", async () => {
    const t0 = Date.now();
    const msgs = [{ n: 1, sender: "Priya", time: "10:00", fromClient: true, text: "Need a website" }];
    await expect(extractThreadWithLlm(cfg("/busy-once", 3000), msgs)).resolves.toEqual([]);
    expect(limited).toBe(2);
    expect(Date.now() - t0).toBeGreaterThanOrEqual(900);
  });
  it("a reply in the wrong shape is retried once in json_object mode, within the deadline", async () => {
    const t0 = Date.now();
    await expect(extractWithLlm(cfg("/shape", 3000), "Make it 12 pages")).resolves.toEqual([
      { dimension: 2, label: "confirmed", claim: "Deliverables: 12 pages", quote: "12 pages", why: null },
    ]);
    expect(shapeCalls).toEqual(["json_schema", "json_object"]);
    expect(Date.now() - t0).toBeLessThan(3000);
    // Too little time left for a retry: the format error, not a second call.
    shapeCalls.length = 0;
    await expect(extractWithLlm(cfg("/shape", 1), "Make it 12 pages")).rejects.toThrow();
    expect(shapeCalls.length).toBeLessThanOrEqual(1);
  });
  it("an empty-quote point is discarded with a reason, not a format failure, and the rest is kept", async () => {
    const r = await analyze("Make it 12 pages", { propose: (t) => extractWithLlm(cfg("/empty"), t) });
    expect(r.mode).toBe("full");
    expect(r.discarded).toEqual([{ claim: "Project type & goal", quote: "", reason: "No quote: the AI named a point the text does not state." }]);
    expect(r.points.find((p) => p.quote?.text === "12 pages")?.label).toBe("confirmed");
  });
  it("accepts a well-formed reply", async () => {
    await expect(extractWithLlm(cfg("/ok"), "Build a website")).resolves.toEqual([]);
  });
  it("audits fall back to rules on timeout or a malformed reply", async () => {
    const r = await auditBrief("Need a website", "- Website", { propose: (q, l) => auditWithLlm(cfg("/hang"), q, l) });
    expect(r.mode).toBe("rules-only");
    expect(r.fallbackReason).toContain("the AI took longer than 0.3 s");
    const bad = await auditBrief("Need a website", "- Website", { propose: (q, l) => auditWithLlm(cfg("/ok"), q, l) });
    expect(bad.fallbackReason).toContain("did not match the expected format");
    expect(bad.items[0].label).toBe("supported");
  });
});
