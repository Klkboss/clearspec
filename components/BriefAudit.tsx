"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { AuditItem, AuditLabel, AuditResult, Quote } from "@/lib/types";
import { MAX_INPUT } from "@/lib/analyze";
import { assumptionsText, auditBrief, MAX_BRIEF, MAX_ITEMS, splitBrief } from "@/lib/audit";
import { maskPII } from "@/lib/pii";
import { maskedOver, postOrLocal, tooShort } from "./api";
import { useSessionSnapshot } from "./session";
import { AUDIT_SAMPLE } from "./samples";
import { tip } from "./Guide";

// Same proofreading marks as the request view: solid = supported, wavy amber = assumed, wavy red = contradicted.
const MARK: Record<AuditLabel, string> = { supported: "confirmed", assumed: "unclear", contradicted: "conflict" };
const TAG: Record<AuditLabel, string> = { supported: "confirmed", assumed: "unclear", contradicted: "missing" };
const TEXT: Record<AuditLabel, string> = { supported: "Supported", assumed: "Assumed", contradicted: "Contradicted" };
const ORDER: AuditLabel[] = ["contradicted", "assumed", "supported"];

/** The start-page card: the client's request and the brief to check. */
export function AuditForm({
  onResult,
  onBusy,
  confirm,
}: {
  onResult: (r: AuditResult, masked: number) => void;
  onBusy: (busy: boolean) => void;
  /** The page's in-app confirmation (the same one upload uses). */
  confirm: (message: string, yes: string) => Promise<boolean>;
}) {
  const [request, setRequest] = useState("");
  const [brief, setBrief] = useState("");
  const [mask, setMask] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Kept when switching modes, viewing the result, or refreshing.
  useSessionSnapshot("audit-form", { request, brief, mask }, (s) => {
    setRequest(s.request);
    setBrief(s.brief);
    setMask(s.mask);
  });
  useEffect(() => onBusy(loading), [loading, onBusy]);

  async function run(req = request, br = brief) {
    const r = req.trim();
    const b = br.trim();
    const problem = !r
      ? "Paste the client's request first."
      : !b
        ? "Paste the brief you want to check."
        : tooShort(r) || tooShort(b)
          ? `The ${tooShort(r) ? "request" : "brief"} is too short to check. Paste a sentence or more.`
          : r.length > MAX_INPUT
            ? `The request is ${r.length.toLocaleString()} characters; the limit is ${MAX_INPUT.toLocaleString()}.`
            : b.length > MAX_BRIEF
              ? `The brief is ${b.length.toLocaleString()} characters; the limit is ${MAX_BRIEF.toLocaleString()}.`
              : splitBrief(b).length > MAX_ITEMS
                ? `The brief has more than ${MAX_ITEMS} lines. Paste the part you want checked.`
                : null;
    if (problem) return setError(problem);
    const mr = mask ? maskPII(r) : { text: r, count: 0 };
    const mb = mask ? maskPII(b) : { text: b, count: 0 };
    if (mr.text.length > MAX_INPUT) return setError(maskedOver("contact details", "request", mr.text.length, MAX_INPUT));
    if (mb.text.length > MAX_BRIEF) return setError(maskedOver("contact details", "brief", mb.text.length, MAX_BRIEF));
    setError(null);
    setLoading(true);
    const res = await postOrLocal<AuditResult>({ text: mr.text, brief: mb.text }, () => auditBrief(mr.text, mb.text), setError);
    setLoading(false);
    if (res) onResult(res, mr.count + mb.count);
  }

  return (
    <section className="paste audit-form" aria-label="Audit a brief">
      <div className="paste-head">
        <label htmlFor="audit-req" className="eyebrow">
          The client&apos;s request
        </label>
        <span className={`count ${request.length > MAX_INPUT ? "over" : ""}`}>
          {request.length} / {MAX_INPUT}
        </span>
      </div>
      <textarea id="audit-req" value={request} onChange={(e) => setRequest(e.target.value)} placeholder="What the client actually wrote…" rows={4} />
      <div className="paste-head">
        <label htmlFor="audit-brief" className="eyebrow">
          The brief to check
        </label>
        <span className={`count ${brief.length > MAX_BRIEF ? "over" : ""}`}>
          {brief.length} / {MAX_BRIEF}
        </span>
      </div>
      <textarea
        id="audit-brief"
        value={brief}
        onChange={(e) => setBrief(e.target.value)}
        placeholder="A brief from a colleague, an agency template or ChatGPT…"
        rows={6}
      />
      <div className="samples">
        <span className="muted small">Try a sample:</span>
        <button
          className="chip"
          disabled={loading}
          type="button"
          onClick={async () => {
            const typed = (request.trim() && request.trim() !== AUDIT_SAMPLE.request) || (brief.trim() && brief.trim() !== AUDIT_SAMPLE.brief);
            if (typed && !(await confirm(`Replace the text in both boxes with the “${AUDIT_SAMPLE.label}” sample?`, "Replace"))) return;
            setRequest(AUDIT_SAMPLE.request);
            setBrief(AUDIT_SAMPLE.brief);
            run(AUDIT_SAMPLE.request, AUDIT_SAMPLE.brief);
          }}
        >
          {AUDIT_SAMPLE.label}
        </button>
      </div>
      <div className="paste-foot">
        <label className="switch">
          <input type="checkbox" role="switch" checked={mask} onChange={(e) => setMask(e.target.checked)} />
          Mask emails &amp; phone numbers
        </label>
        <button className="primary" onClick={() => run()} disabled={loading} type="button">
          {loading ? "Checking…" : "Check brief →"}
        </button>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

/** Splits text into plain runs and marked runs (non-overlapping spans, in order). */
function runs<T extends { start: number; end: number }>(text: string, spans: T[]): { text: string; span?: T }[] {
  const out: { text: string; span?: T }[] = [];
  let pos = 0;
  for (const s of [...spans].sort((a, b) => a.start - b.start)) {
    if (s.start < pos) continue;
    if (s.start > pos) out.push({ text: text.slice(pos, s.start) });
    out.push({ text: text.slice(s.start, s.end), span: s });
    pos = s.end;
  }
  if (pos < text.length) out.push({ text: text.slice(pos) });
  return out;
}

/** The audit result: the brief marked line by line, notes, the request with sources, and the list to send. */
export function AuditView({
  result,
  maskedCount,
  onCopy,
  footer,
}: {
  result: AuditResult;
  maskedCount: number;
  onCopy: (text: string, what: string) => void;
  footer: ReactNode;
}) {
  const [active, setActive] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [showDebug, setShowDebug] = useState(false);
  const labelled = result.items.filter((i) => i.label);
  const shown = result.items.find((i) => i.id === (hover ?? active));
  const { counts } = result;
  // The button that started the audit is gone, so move focus to the result's heading.
  useEffect(() => document.querySelector<HTMLElement>(".desk-title")?.focus({ preventScroll: true }), []);

  function select(id: string) {
    setActive(id);
    document.getElementById(`an-${id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }
  const hl = (it: AuditItem) => `hl hl-${MARK[it.label!]} ${active === it.id ? "hl-active" : ""} ${hover === it.id ? "hl-hover" : ""}`;

  return (
    <>
      <div className="status" role="status">
        <div className="status-main">
          <span className={`mode mode-${result.mode}`}>{result.mode === "full" ? "AI + rules, verified" : "Rules-only mode"}</span>
          {result.fallbackReason && <span className="muted small">{result.fallbackReason}</span>}
          <span className="muted small">Draft: review before sending to your client.</span>
          <button className="link small" onClick={() => setShowDebug((v) => !v)} type="button">
            {showDebug ? "Hide" : "Show"} verifier log ({result.discarded.length} discarded)
          </button>
        </div>
      </div>

      {showDebug && (
        <div className="card debug">
          <b>AI quotes discarded by the verifier</b>
          {result.discarded.length === 0 ? (
            <p className="muted small">Nothing was discarded.</p>
          ) : (
            <ul>
              {result.discarded.map((d, i) => (
                <li key={i}>
                  <b>{d.claim}</b>: quoted “{d.quote}”. {d.reason}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <main className="workspace">
        <div className="desk" id="review">
          <div className="desk-head">
            <div>
              <p className="eyebrow">The brief, checked against the request</p>
              <h2 className="desk-title" tabIndex={-1}>
                Brief audit
              </h2>
            </div>
            <p className="counts">
              <span className="tag tag-confirmed" {...tip("supported")}>{counts.supported} supported</span>{" "}
              <span className="tag tag-unclear" {...tip("assumed")}>{counts.assumed} assumed</span>{" "}
              <span className="tag tag-missing" {...tip("contradicted")}>{counts.contradicted} contradicted</span>
            </p>
          </div>

          <div className="desk-body">
            <section className="doc" aria-label="Audited brief">
              <div className="doc-meta">
                <span>Brief · {labelled.length} lines checked</span>
                <span>
                  {maskedCount} contact detail{maskedCount === 1 ? "" : "s"} masked
                </span>
              </div>
              <div className="original audit-brief">
                {runs(result.brief, labelled).map((r, i) =>
                  r.span ? (
                    <mark
                      key={i}
                      className={hl(r.span)}
                      onMouseEnter={() => setHover(r.span!.id)}
                      onMouseLeave={() => setHover(null)}
                      onFocus={() => setHover(r.span!.id)}
                      onBlur={() => setHover(null)}
                      onClick={() => select(r.span!.id)}
                      onKeyDown={(e) => {
                        if (e.key !== "Enter" && e.key !== " ") return;
                        e.preventDefault();
                        select(r.span!.id);
                      }}
                      role="button"
                      tabIndex={0}
                      title={`${TEXT[r.span.label!]}: click to see why`}
                    >
                      {r.text}
                      <span className="sr-only"> ({TEXT[r.span.label!].toLowerCase()})</span>
                    </mark>
                  ) : (
                    <span key={i}>{r.text}</span>
                  ),
                )}
              </div>
              <p className="legend">
                <span className="hl hl-confirmed">supported</span> <span className="hl hl-unclear">assumed</span>{" "}
                <span className="hl hl-conflict">contradicted</span> · click a line to see its source in the request
              </p>
            </section>

            <section className="notes" aria-label="Line notes">
              {labelled.length === 0 && <p className="tbc-box">No lines to check. Start a new audit and paste a brief with one requirement per line.</p>}
              {ORDER.flatMap((l) => labelled.filter((i) => i.label === l)).map((it) => (
                <div
                  key={it.id}
                  id={`an-${it.id}`}
                  className={`point point-${MARK[it.label!]} ${active === it.id ? "point-active" : ""} ${hover === it.id ? "point-hover" : ""}`}
                  onMouseEnter={() => setHover(it.id)}
                  onMouseLeave={() => setHover(null)}
                >
                  <div
                    className="point-main"
                    role="button"
                    tabIndex={0}
                    onClick={() => setActive(it.id)}
                    onKeyDown={(e) => {
                      if (e.key !== "Enter" && e.key !== " ") return;
                      e.preventDefault();
                      setActive(it.id);
                    }}
                  >
                    <div className="point-head">
                      <span className={`tag tag-${TAG[it.label!]}`} {...tip(it.label!, false)}>
                        {TEXT[it.label!]}
                      </span>
                      {it.source === "llm" && <span className="src">AI, quote verified</span>}
                    </div>
                    <p className="point-claim">{it.text}</p>
                    {it.quotes.map((q) => (
                      <p key={q.start} className="point-quote">
                        Request: “{q.text}”
                      </p>
                    ))}
                    {it.why && <p className="point-why">{it.why}</p>}
                  </div>
                </div>
              ))}
            </section>
          </div>
          {footer}
        </div>

        <aside className="spec" id="spec" aria-label="Request and assumptions">
          <div className="spec-body">
            <p className="eyebrow">The client&apos;s request</p>
            <div className="audit-request" aria-label="Client's request">
              {runs<Quote>(result.request, shown?.quotes ?? []).map((r, i) =>
                r.span ? (
                  <mark key={i} className={`hl hl-${MARK[shown!.label!]}`}>
                    {r.text}
                  </mark>
                ) : (
                  <span key={i}>{r.text}</span>
                ),
              )}
            </div>
            <p className="muted small">
              {shown?.quotes.length ? "Marked: the words this line rests on." : "Select a line to see its source here."}
            </p>
            <h3 className="audit-h">Assumptions to confirm with the client</h3>
            <pre className="assumptions">{assumptionsText(result.items)}</pre>
          </div>
          <div className="spec-actions">
            <button className="primary" type="button" onClick={() => onCopy(assumptionsText(result.items), "Assumptions")}>
              Copy assumptions
            </button>
          </div>
        </aside>
      </main>
    </>
  );
}
