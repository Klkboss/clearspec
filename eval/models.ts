/**
 * Model benchmark: json_schema support, latency, and how many proposed quotes survive the verifier,
 * on the 4 UI samples. Reads the key from .env.local; prints no secrets.
 *   npm run eval:models -- gemma-4-26b-a4b-it glm-5.3-flash@low
 * (`model@effort` sends reasoning_effort.)
 */
import { existsSync } from "node:fs";
import { SAMPLES } from "../components/samples";
import { extractWithLlm, llmConfigFromEnv } from "../lib/llm/extract";
import { applyLabelRules } from "../lib/verify/labels";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

async function main() {
  const base = llmConfigFromEnv();
  if (!base) throw new Error("Set LLM_API_KEY in .env.local first.");
  for (const arg of process.argv.slice(2)) {
    const [model, reasoningEffort] = arg.split("@");
    const cfg = { ...base, model, reasoningEffort, timeoutMs: 30000 };
    const probe = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.apiKey}` },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: "Say ok." }],
        response_format: {
          type: "json_schema",
          json_schema: { name: "x", strict: true, schema: { type: "object", additionalProperties: false, required: ["ok"], properties: { ok: { type: "string" } } } },
        },
      }),
    });
    console.log(`\n== ${arg}: json_schema ${probe.ok ? "supported" : `rejected (HTTP ${probe.status})`}`);
    const times: number[] = [];
    for (const s of SAMPLES) {
      const t0 = Date.now();
      try {
        const c = await extractWithLlm(cfg, s.text);
        const l = applyLabelRules(s.text, c);
        times.push(Date.now() - t0);
        const conf = l.points.filter((p) => p.label === "confirmed").length;
        console.log(`  ${s.label.padEnd(20)} ${String(times.at(-1)).padStart(6)} ms  proposed ${c.length}  kept ${l.points.length}  discarded ${l.discarded.length}  confirmed ${conf}`);
        for (const d of l.discarded) console.log(`      discarded: "${d.quote}" (${d.reason})`);
      } catch (e) {
        console.log(`  ${s.label.padEnd(20)} ${String(Date.now() - t0).padStart(6)} ms  ERROR ${(e as Error).message.slice(0, 160)}`);
      }
    }
    if (times.length) console.log(`  max ${Math.max(...times)} ms, mean ${Math.round(times.reduce((a, b) => a + b) / times.length)} ms`);
  }
}

main();
