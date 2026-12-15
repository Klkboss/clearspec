import { NextResponse } from "next/server";
import { MAX_INPUT } from "@/lib/analyze";
import { analyzeInput, checkInput, type ThreadOptions } from "@/lib/thread/analyze";
import { auditBrief, MAX_BRIEF, MAX_ITEMS, splitBrief } from "@/lib/audit";
import { auditWithLlm, extractThreadWithLlm, extractWithLlm, llmConfigFromEnv } from "@/lib/llm/extract";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Simple in-memory rate limit per IP (resets on cold start; good enough for a demo deployment).
const hits = new Map<string, { n: number; t: number }>();
// Requests per minute per IP; the e2e test server raises it (playwright.config.ts) so the suite isn't throttled.
const LIMIT = Number(process.env.RATE_LIMIT_PER_MIN) || 20;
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

  const cfg = llmConfigFromEnv();

  // Brief Audit: { text: request, brief }.
  const brief = (body as { brief?: unknown })?.brief;
  if (brief !== undefined) {
    if (text.length > MAX_INPUT) return NextResponse.json({ error: `Requests are limited to ${MAX_INPUT} characters.` }, { status: 413 });
    if (typeof brief !== "string" || !brief.trim()) return NextResponse.json({ error: "Paste the brief you want to check." }, { status: 400 });
    if (brief.length > MAX_BRIEF) return NextResponse.json({ error: `Briefs are limited to ${MAX_BRIEF} characters.` }, { status: 413 });
    if (splitBrief(brief).length > MAX_ITEMS) return NextResponse.json({ error: `Briefs are limited to ${MAX_ITEMS} lines.` }, { status: 413 });
    const result = await auditBrief(text, brief, cfg ? { propose: (r, lines) => auditWithLlm(cfg, r, lines) } : {});
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  }

  // Optional thread options: { plain?: boolean, client?: string | null, document?: string }. The server splits the text itself.
  const thread = (body as { thread?: unknown })?.thread ?? {};
  const t = thread as Record<string, unknown>;
  if (
    typeof thread !== "object" ||
    thread === null ||
    (t.plain !== undefined && typeof t.plain !== "boolean") ||
    (t.client != null && typeof t.client !== "string") ||
    (t.document !== undefined && typeof t.document !== "string")
  )
    return NextResponse.json({ error: "Invalid thread options." }, { status: 400 });
  const topts: ThreadOptions = { plain: t.plain as boolean | undefined, client: t.client as string | null | undefined, document: (t.document as string | undefined)?.slice(0, 200) };
  const inputError = checkInput(text, topts);
  if (inputError) return NextResponse.json({ error: inputError }, { status: 413 });

  // The request text is never logged or stored.
  const result = await analyzeInput(text, topts, cfg ? { propose: (t) => extractWithLlm(cfg, t), proposeThread: (m) => extractThreadWithLlm(cfg, m) } : {});
  return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
}
