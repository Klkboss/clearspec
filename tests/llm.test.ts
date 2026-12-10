import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { extractWithLlm, type LlmConfig } from "../lib/llm/extract";
import { analyze } from "../lib/analyze";

// A fake OpenAI-compatible provider: the path picks the behaviour.
let server: Server;
let base = "";
beforeAll(async () => {
  server = createServer((req, res) => {
    if (req.url?.startsWith("/hang/")) return; // never answers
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
    await expect(extractWithLlm(cfg("/hang"), "Build a website")).rejects.toThrow(/timed out/);
    expect(Date.now() - t0).toBeLessThan(2000);
    const r = await analyze("Build a website", { propose: (t) => extractWithLlm(cfg("/hang"), t) });
    expect(r.mode).toBe("rules-only");
    expect(r.fallbackReason).toMatch(/timed out/);
  });
  it("accepts a well-formed reply", async () => {
    await expect(extractWithLlm(cfg("/ok"), "Build a website")).resolves.toEqual([]);
  });
});
