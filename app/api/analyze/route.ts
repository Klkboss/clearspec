import { NextResponse } from "next/server";
import { analyze, MAX_INPUT } from "@/lib/analyze";
import { extractWithLlm, llmConfigFromEnv } from "@/lib/llm/extract";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Simple in-memory rate limit per IP (resets on cold start; good enough for a demo deployment).
const hits = new Map<string, { n: number; t: number }>();
const LIMIT = 20; // requests
const WINDOW = 60_000; // per minute

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const now = Date.now();
  const h = hits.get(ip);
  if (h && now - h.t < WINDOW) {
    if (++h.n > LIMIT) return NextResponse.json({ error: "Too many requests. Please wait a minute." }, { status: 429 });
  } else hits.set(ip, { n: 1, t: now });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const text = typeof (body as { text?: unknown })?.text === "string" ? (body as { text: string }).text : "";
  if (!text.trim()) return NextResponse.json({ error: "Paste a project request first." }, { status: 400 });
  if (text.length > MAX_INPUT) {
    return NextResponse.json({ error: `Requests are limited to ${MAX_INPUT} characters.` }, { status: 413 });
  }

  const cfg = llmConfigFromEnv();
  // The request text is never logged or stored.
  const result = await analyze(text, cfg ? { propose: (t) => extractWithLlm(cfg, t) } : {});
  return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
}
