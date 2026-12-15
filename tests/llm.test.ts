import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { auditWithLlm, extractWithLlm, type LlmConfig } from "../lib/llm/extract";
import { analyze } from "../lib/analyze";
import { auditBrief } from "../lib/audit";

// A fake OpenAI-compatible provider: the path picks the behaviour.
let server: Server;
let base = "";
beforeAll(async () => {
  server = createServer((req, res) => {
    if (req.url?.startsWith("/hang/")) return; // never answers
    const status = Number(req.url?.split("/")[1]);
    if (status >= 400) {
      res.writeHead(status, { "Content-Type": "application/json" });
      return res.end('{"error":{"message":"internal provider detail"}}');
    }
    res.writeHead(200, { "Content-Type": "application/json" });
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
