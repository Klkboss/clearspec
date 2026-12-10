"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { AnalysisResult, DimensionId, Label, Point } from "@/lib/types";
import { DIM, DIMENSIONS } from "@/lib/dimensions";
import { analyze, MAX_INPUT } from "@/lib/analyze";
import { addMissing, rankQuestions, readiness } from "@/lib/compose/assemble";
import {
  TBC,
  briefMarkdown,
  briefPlainText,
  composeBrief,
  composeChecklist,
  fieldText,
  questionsMessage,
} from "@/lib/compose/brief";
import { maskPII } from "@/lib/pii";
import { applyReply, type ChangeLogEntry } from "@/lib/compose/resolve";
import { segmentText } from "./highlight";
import { SAMPLES } from "./samples";

type Tab = "brief" | "checklist" | "questions";

// The server gives the AI 8 s; this only catches a server or network that hangs.
const SERVER_TIMEOUT_MS = 20_000;

const LABEL_TEXT: Record<Label, string> = { confirmed: "Confirmed", unclear: "Unclear", missing: "Missing" };

const MARK_TITLE = {
  confirmed: "Confirmed: click to see the point",
  unclear: "Unclear: click to see why",
  conflict: "Conflict: two wishes clash. Click to see the question",
};

function Tag({ label }: { label: Label | "tbc" }) {
  const text = label === "tbc" ? TBC : LABEL_TEXT[label];
  return <span className={`tag tag-${label}`}>{text}</span>;
}

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

export default function ClearSpec() {
  const [input, setInput] = useState("");
  const [mask, setMask] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [points, setPoints] = useState<Point[]>([]);
  const [overrides, setOverrides] = useState<Partial<Record<DimensionId, string>>>({});
  const [message, setMessage] = useState("");
  const [messageEdited, setMessageEdited] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  // Point ids under the pointer/focus, mirrored between the original text, the review list and the brief.
  const [hover, setHover] = useState<string[]>([]);
  const [tab, setTab] = useState<Tab>("brief");
  const [toast, setToast] = useState<string | null>(null);
  const [showDebug, setShowDebug] = useState(false);
  const [maskedCount, setMaskedCount] = useState(0);
  const [reply, setReply] = useState("");
  const [resolving, setResolving] = useState(false);
  const [changeLog, setChangeLog] = useState<ChangeLogEntry[]>([]);
  const originalRef = useRef<HTMLDivElement>(null);

  // Everything downstream of the points is recomputed by code, never by the model.
  const questions = useMemo(() => rankQuestions(points), [points]);
  const ready = useMemo(() => readiness(points), [points]);
  const fields = useMemo(() => composeBrief(points, overrides), [points, overrides]);
  const checklist = useMemo(() => composeChecklist(points), [points]);
  const segments = useMemo(() => (result ? segmentText(result.original, points) : []), [result, points]);

  useEffect(() => {
    if (!messageEdited) setMessage(questionsMessage(questions));
  }, [questions, messageEdited]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 1800);
    return () => clearTimeout(t);
  }, [toast]);

  const updatePoints = (next: Point[]) => setPoints(addMissing(next));

  /** Runs the pipeline on the server; null means an input error was shown. */
  async function fetchAnalysis(text: string): Promise<AnalysisResult | null> {
    // Reliability fallback: if the server can't answer, the same pipeline runs in the browser without the AI step.
    const inBrowser = async (why: string) => {
      const local = await analyze(text);
      local.fallbackReason = `${why} Showing the rules-only analysis, run in your browser (still fully verified).`;
      return local;
    };
    try {
      const r = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
        signal: AbortSignal.timeout(SERVER_TIMEOUT_MS),
      });
      if (r.status === 400 || r.status === 413) {
        const j = await r.json().catch(() => ({}));
        setError(j.error ?? "Request rejected.");
        return null;
      }
      if (r.status === 429) return await inBrowser("You've sent a lot of requests this minute, so the AI step is paused for you.");
      if (!r.ok) throw new Error(`the server returned an error (HTTP ${r.status})`);
      return (await r.json()) as AnalysisResult;
    } catch (e) {
      const name = (e as Error).name;
      return await inBrowser(
        name === "TimeoutError"
          ? `The server took longer than ${SERVER_TIMEOUT_MS / 1000} s.`
          : `The server couldn't answer (${(e as Error).message}).`,
      );
    }
  }

  async function run(source = input) {
    const raw = source.trim();
    if (!raw) {
      setError("Paste a project request first.");
      return;
    }
    if (raw.length > MAX_INPUT) {
      setError(`That's ${raw.length.toLocaleString()} characters; the limit is ${MAX_INPUT.toLocaleString()}. Paste just the request itself, without the email thread or signature.`);
      return;
    }
    setError(null);
    setLoading(true);
    const { text, count } = mask ? maskPII(raw) : { text: raw, count: 0 };
    setMaskedCount(count);
    const res = await fetchAnalysis(text);
    if (!res) return setLoading(false);
    setResult(res);
    setPoints(res.points);
    setOverrides({});
    setMessageEdited(false);
    setActive(null);
    setChangeLog([]);
    setReply("");
    setTab("brief");
    setLoading(false);
  }

  function selectPoint(id: string) {
    setActive(id);
    const el = originalRef.current?.querySelector(`[data-pids~="${id}"]`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    document.getElementById(`pt-${id}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function relabel(id: string, label: "confirmed" | "unclear") {
    // A point becomes "confirmed by you" only if the request itself did not confirm it.
    const origLabel = result?.points.find((o) => o.id === id)?.label;
    updatePoints(
      points.map((p) =>
        p.id === id
          ? { ...p, label, edited: true, userConfirmed: label === "confirmed" && (p.source === "user" || origLabel !== "confirmed") }
          : p,
      ),
    );
  }

  const editClaim = (id: string, claim: string) =>
    updatePoints(points.map((p) => (p.id === id ? { ...p, claim, edited: true } : p)));

  const remove = (id: string) => updatePoints(points.filter((p) => p.id !== id));

  function answerMissing(dim: DimensionId, answer: string) {
    if (!answer.trim()) return;
    const p: Point = {
      id: `u-${Date.now()}`,
      dimension: dim,
      label: "confirmed",
      claim: `${DIM[dim].briefField}: ${answer.trim()}`,
      source: "user",
      edited: true,
      userConfirmed: true,
      why: "Confirmed by you (not in the original request).",
    };
    updatePoints([...points, p]);
  }

  // I-3 Resolve mode: the reply goes through the same pipeline; quotes are verified against the reply.
  async function resolveReply() {
    const raw = reply.trim();
    if (!raw) return setToast("Paste the client's reply first");
    if (raw.length > MAX_INPUT) return setToast(`Replies are limited to ${MAX_INPUT.toLocaleString()} characters`);
    setResolving(true);
    setError(null);
    const r = await fetchAnalysis(mask ? maskPII(raw).text : raw);
    setResolving(false);
    if (!r) return;
    const out = applyReply(points, r);
    updatePoints(out.points);
    setChangeLog((l) => [...l, ...out.log]);
    setReply("");
    setToast(
      out.log.length
        ? `${out.log.length} point${out.log.length > 1 ? "s" : ""} updated from the reply`
        : "Nothing in the reply confirms an open point yet",
    );
  }

  async function doCopy(text: string, what: string) {
    setToast((await copy(text)) ? `${what} copied` : "Copy failed: select and copy manually");
  }

  function download() {
    if (!result) return;
    const blob = new Blob([briefMarkdown(fields, checklist, questions, result.original)], { type: "text/markdown" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "project-brief.md";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const byLabel = (l: Label) => points.filter((p) => p.label === l);
  const REVIEW_ORDER: Label[] = ["unclear", "confirmed", "missing"];
  const isHovered = (ids: string[]) => ids.some((id) => hover.includes(id));

  // ↑/↓ or j/k step through the points in the order they are shown; Esc clears.
  function onReviewKey(e: React.KeyboardEvent) {
    if ((e.target as HTMLElement).closest("input, select, textarea")) return;
    const order = REVIEW_ORDER.flatMap(byLabel);
    if (e.key === "Escape") return setActive(null);
    const step = e.key === "ArrowDown" || e.key === "j" ? 1 : e.key === "ArrowUp" || e.key === "k" ? -1 : 0;
    if (!step || !order.length) return;
    e.preventDefault();
    const i = order.findIndex((p) => p.id === active);
    const next = order[Math.min(order.length - 1, Math.max(0, i < 0 ? 0 : i + step))];
    selectPoint(next.id);
    document.querySelector<HTMLElement>(`#pt-${CSS.escape(next.id)} .point-main`)?.focus({ preventScroll: true });
  }

  return (
    <div className="app">
      <header className="top">
        <div>
          <h1>
            Brief<span>Ready</span>
          </h1>
          <p className="tagline">If the client didn&apos;t write it, ClearSpec doesn&apos;t confirm it.</p>
        </div>
        {result && (
          <div className="meter" aria-label={`Readiness ${ready} of 12 dimensions confirmed`}>
            <div className="meter-num">
              {ready}
              <small>/12</small>
            </div>
            <div className="meter-bar">
              <div style={{ width: `${(ready / 12) * 100}%` }} />
            </div>
            <div className="meter-label">brief dimensions confirmed</div>
          </div>
        )}
      </header>

      <section className="input card" aria-label="Paste request">
        <label htmlFor="req" className="input-label">
          Paste one project request (from email, WhatsApp, Upwork…)
        </label>
        <textarea
          id="req"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="e.g. Build a modern website quickly"
          rows={4}
        />
        <div className="input-row">
          <div className="samples">
            <span className="muted">Try a sample:</span>
            {SAMPLES.map((s) => (
              <button
                key={s.label}
                className="chip"
                disabled={loading}
                onClick={() => {
                  setInput(s.text);
                  run(s.text);
                }}
                type="button"
              >
                {s.label}
              </button>
            ))}
          </div>
          <div className="actions">
            <label className="check">
              <input type="checkbox" checked={mask} onChange={(e) => setMask(e.target.checked)} /> Mask emails &amp; phone numbers
            </label>
            <span className={`small ${input.length > MAX_INPUT ? "over" : "muted"}`}>
              {input.length}/{MAX_INPUT}
            </span>
            <button className="primary" onClick={() => run()} disabled={loading} type="button">
              {loading ? "Analysing…" : "Analyse request"}
            </button>
          </div>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </section>

      {result && (
        <>
          <div className="status" role="status">
            <span className={`mode mode-${result.mode}`}>{result.mode === "full" ? "AI + rules, verified" : "Rules-only mode"}</span>
            {result.fallbackReason && <span className="muted small">{result.fallbackReason}</span>}
            {maskedCount > 0 && <span className="muted small">{maskedCount} contact detail(s) masked before analysis.</span>}
            <span className="muted small">Draft: review before sending to your client.</span>
            <button className="link small" onClick={() => setShowDebug((v) => !v)} type="button">
              {showDebug ? "Hide" : "Show"} verifier log ({result.discarded.length} discarded)
            </button>
          </div>

          {showDebug && (
            <div className="card debug">
              <b>Discarded by the quote verifier</b>
              {result.discarded.length === 0 ? (
                <p className="muted small">Nothing was discarded. Every AI proposal&apos;s quote was found in the request.</p>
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

          <main className="panes">
            {/* ---------- Pane 1: original ---------- */}
            <section className="card pane" aria-label="Original request">
              <h2>① Original request</h2>
              <div className="original" ref={originalRef}>
                {segments.map((s, i) =>
                  s.label ? (
                    <mark
                      key={i}
                      className={`hl hl-${s.label} ${s.pointIds.includes(active ?? "") ? "hl-active" : ""} ${isHovered(s.pointIds) ? "hl-hover" : ""}`}
                      data-pids={s.pointIds.join(" ")}
                      onMouseEnter={() => setHover(s.pointIds)}
                      onMouseLeave={() => setHover([])}
                      onFocus={() => setHover(s.pointIds)}
                      onBlur={() => setHover([])}
                      onClick={() => selectPoint(s.pointIds[0])}
                      title={MARK_TITLE[s.label]}
                      tabIndex={0}
                      onKeyDown={(e) => e.key === "Enter" && selectPoint(s.pointIds[0])}
                    >
                      {s.text}
                      <span className="sr-only"> ({s.label})</span>
                    </mark>
                  ) : (
                    <span key={i}>{s.text}</span>
                  ),
                )}
              </div>
              {byLabel("missing").length > 0 && (
                <div className="missing-block">
                  <p className="missing-head">
                    <span aria-hidden="true">‸</span> Not mentioned anywhere
                  </p>
                  <div className="carets">
                    {byLabel("missing").map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        className={`caret ${active === p.id ? "caret-active" : ""}`}
                        onClick={() => {
                          selectPoint(p.id);
                          document.querySelector<HTMLInputElement>(`#pt-${CSS.escape(p.id)} .answer input`)?.focus({ preventScroll: true });
                        }}
                        onMouseEnter={() => setHover([p.id])}
                        onMouseLeave={() => setHover([])}
                      >
                        <span aria-hidden="true">‸</span>
                        <span className="sr-only">Missing: </span> {DIM[p.dimension].briefField}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <p className="legend small">
                <span className="hl hl-confirmed">confirmed</span> <span className="hl hl-unclear">unclear</span>{" "}
                <span className="hl hl-conflict">conflict</span> <span className="caret-inline">‸ missing</span> · click a mark to
                jump to its point, or hover to see it
              </p>
            </section>

            {/* ---------- Pane 2: review ---------- */}
            <section className="card pane" aria-label="Review" onKeyDown={onReviewKey}>
              <h2>② Review</h2>
              <p className="muted small">
                {byLabel("confirmed").length} confirmed · {byLabel("unclear").length} unclear · {byLabel("missing").length} missing
              </p>
              <p className="muted small kbd-hint">
                Keyboard: <kbd>↑</kbd> <kbd>↓</kbd> (or <kbd>j</kbd> <kbd>k</kbd>) move between points · <kbd>Esc</kbd> clears
              </p>
              {REVIEW_ORDER.map((l) => (
                <div key={l} className="group">
                  <h3>
                    <Tag label={l} />
                  </h3>
                  {byLabel(l).length === 0 && <p className="muted small">None.</p>}
                  {byLabel(l).map((p) => (
                    <PointRow
                      key={p.id}
                      p={p}
                      active={active === p.id}
                      hovered={hover.includes(p.id)}
                      onHover={(on) => setHover(on ? [p.id] : [])}
                      onSelect={() => p.quote && selectPoint(p.id)}
                      onRelabel={(lab) => relabel(p.id, lab)}
                      onEdit={(c) => editClaim(p.id, c)}
                      onRemove={() => remove(p.id)}
                      onAnswer={(a) => answerMissing(p.dimension, a)}
                    />
                  ))}
                </div>
              ))}
            </section>

            {/* ---------- Pane 3: outputs ---------- */}
            <section className="card pane" aria-label="Brief, checklist and questions">
              <div className="tabs" role="tablist">
                {(["brief", "checklist", "questions"] as Tab[]).map((t) => (
                  <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "tab on" : "tab"} onClick={() => setTab(t)} type="button">
                    {t === "brief" ? "③ Brief" : t === "checklist" ? "Checklist" : `Questions (${questions.length})`}
                  </button>
                ))}
              </div>

              {tab === "brief" && (
                <div>
                  <p className="muted small">Built only from confirmed points. Click a field to edit it.</p>
                  <div className="brief">
                    {fields.map((f) => (
                      <div key={f.dimension} className="field">
                        <div className="field-head">
                          <span className="field-name">{f.field}</span>
                          {f.override ? (
                            <span className="tag tag-user">Edited by you</span>
                          ) : f.byYou ? (
                            <span className="tag tag-user">Confirmed by you</span>
                          ) : f.fromReply ? (
                            <span className="tag tag-reply">From client reply</span>
                          ) : f.values.length ? (
                            <span className="tag tag-confirmed">From request</span>
                          ) : (
                            <Tag label="tbc" />
                          )}
                        </div>
                        {!f.override && f.sourceIds.length > 0 && (
                          <div className="prov small muted">
                            from{" "}
                            {points
                              .filter((p) => f.sourceIds.includes(p.id))
                              .map((p) => (
                                <button
                                  key={p.id}
                                  type="button"
                                  className={`link prov-link ${hover.includes(p.id) ? "prov-hover" : ""}`}
                                  title={`Show the point: ${p.claim}`}
                                  onClick={() => selectPoint(p.id)}
                                  onMouseEnter={() => setHover([p.id])}
                                  onMouseLeave={() => setHover([])}
                                >
                                  {p.replyQuote ? `client reply “${p.replyQuote.text}”` : p.quote ? `“${p.quote.text}”` : "your answer"}
                                </button>
                              ))}
                          </div>
                        )}
                        <textarea
                          className={`field-input ${!f.override && !f.values.length ? "is-tbc" : ""}`}
                          value={fieldText(f)}
                          rows={1}
                          onFocus={(e) => {
                            if (!f.override && !f.values.length) e.currentTarget.select();
                          }}
                          onChange={(e) => {
                            const v = e.target.value;
                            setOverrides((o) => ({ ...o, [f.dimension]: v === TBC ? "" : v }));
                          }}
                          aria-label={f.field}
                        />
                      </div>
                    ))}
                  </div>
                  <div className="btns">
                    <button className="primary" type="button" onClick={() => doCopy(briefMarkdown(fields, checklist, questions, result.original), "Brief (Markdown)")}>
                      Copy brief (Markdown)
                    </button>
                    <button type="button" onClick={() => doCopy(briefPlainText(fields, checklist), "Brief (plain text)")}>
                      Copy as plain text
                    </button>
                    <button type="button" onClick={download}>
                      Download .md
                    </button>
                    {Object.keys(overrides).length > 0 && (
                      <button type="button" className="link" onClick={() => setOverrides({})}>
                        Reset edits
                      </button>
                    )}
                  </div>
                </div>
              )}

              {tab === "checklist" && (
                <div>
                  <p className="muted small">Deliverables the client actually stated.</p>
                  {checklist.length === 0 ? (
                    <p className="tbc-box">No deliverables are confirmed yet. Send the questions first.</p>
                  ) : (
                    <ul className="checklist">
                      {checklist.map((c) => (
                        <li key={c.id}>
                          <label>
                            <input type="checkbox" /> {c.text}
                          </label>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="btns">
                    <button type="button" onClick={() => doCopy(checklist.map((c) => `- [ ] ${c.text}`).join("\n") || "- [ ] To be confirmed", "Checklist")}>
                      Copy checklist
                    </button>
                  </div>
                </div>
              )}

              {tab === "questions" && (
                <div>
                  <p className="muted small">Ranked: P1 blocks scope or the estimate · P2 affects cost or effort · P3 is preference.</p>
                  <ol className="qlist">
                    {questions.map((q) => (
                      <li key={q.id}>
                        <span className={`prio p${q.priority}`}>P{q.priority}</span> {q.text}
                      </li>
                    ))}
                  </ol>
                  <label className="input-label" htmlFor="msg">
                    Message to send (editable)
                  </label>
                  <textarea
                    id="msg"
                    className="msg"
                    rows={9}
                    value={message}
                    onChange={(e) => {
                      setMessage(e.target.value);
                      setMessageEdited(true);
                    }}
                  />
                  <div className="btns">
                    <button className="primary" type="button" onClick={() => doCopy(message, "Questions")}>
                      Copy questions
                    </button>
                    {messageEdited && (
                      <button type="button" className="link" onClick={() => setMessageEdited(false)}>
                        Regenerate
                      </button>
                    )}
                  </div>
                </div>
              )}
            </section>
          </main>

          <section className="card resolve" aria-label="Client reply">
            <h2>④ Client replied?</h2>
            <p className="muted small">
              Paste their answer. It is checked the same way: only points their reply clearly confirms move to Confirmed, and the brief
              and questions update.
            </p>
            <textarea
              id="reply"
              aria-label="Client reply"
              value={reply}
              onChange={(e) => setReply(e.target.value)}
              placeholder="e.g. The deadline is 1 November 2027 and the budget is ₹40,000."
              rows={3}
            />
            <div className="btns">
              <button className="primary" type="button" onClick={resolveReply} disabled={resolving}>
                {resolving ? "Checking reply…" : "Update from reply"}
              </button>
            </div>
            {changeLog.length > 0 && (
              <div className="changelog">
                <b>Change log</b>
                <ul>
                  {changeLog.map((c, i) => (
                    <li key={i}>
                      <button type="button" className="link" onClick={() => selectPoint(c.pointId)}>
                        {DIM[c.dimension].name}
                      </button>
                      : {c.kind === "upgraded" ? <>{c.before} → <b>{c.after}</b></> : <>added <b>{c.after}</b></>}{" "}
                      <span className="muted">(client: “{c.replyQuote}”)</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </>
      )}

      {!result && (
        <section className="how">
          <div className="card">
            <b>1 · Paste</b>
            <p>One request, in English or Hinglish.</p>
          </div>
          <div className="card">
            <b>2 · Review</b>
            <p>Every point is Confirmed, Unclear or Missing, with the client&apos;s exact words highlighted.</p>
          </div>
          <div className="card">
            <b>3 · Fix</b>
            <p>Relabel, edit, or answer missing items from your call with the client.</p>
          </div>
          <div className="card">
            <b>4 · Send</b>
            <p>Copy the brief and a short, prioritised list of questions.</p>
          </div>
        </section>
      )}

      <footer className="foot small muted">
        ClearSpec · Team 2611uday.chahal · The AI only proposes points; code checks every quote against your request,
        and the brief is written from confirmed points only. Your request is not stored.
      </footer>

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}

function PointRow({
  p,
  active,
  hovered,
  onHover,
  onSelect,
  onRelabel,
  onEdit,
  onRemove,
  onAnswer,
}: {
  p: Point;
  active: boolean;
  hovered: boolean;
  onHover: (on: boolean) => void;
  onSelect: () => void;
  onRelabel: (l: "confirmed" | "unclear") => void;
  onEdit: (c: string) => void;
  onRemove: () => void;
  onAnswer: (a: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(p.claim);
  const [answer, setAnswer] = useState("");
  const dim = DIMENSIONS.find((d) => d.id === p.dimension)!;

  return (
    <div
      id={`pt-${p.id}`}
      className={`point point-${p.label} ${active ? "point-active" : ""} ${hovered ? "point-hover" : ""}`}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
    >
      <div
        className="point-main"
        onClick={onSelect}
        role={p.quote ? "button" : undefined}
        tabIndex={p.quote ? 0 : -1}
        onKeyDown={(e) => e.key === "Enter" && onSelect()}
        onFocus={() => onHover(true)}
        onBlur={() => onHover(false)}
      >
        <div className="point-dim small muted">{dim.name}</div>
        {editing ? (
          <input
            className="point-edit"
            value={draft}
            autoFocus
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                onEdit(draft);
                setEditing(false);
              }
              if (e.key === "Escape") setEditing(false);
            }}
            onBlur={() => {
              onEdit(draft);
              setEditing(false);
            }}
          />
        ) : (
          <div className="point-claim">{p.claim}</div>
        )}
        {p.quote && <div className="point-quote">“{p.quote.text}”</div>}
        {p.replyQuote && <div className="point-quote">Client replied: “{p.replyQuote.text}”</div>}
        {p.why && <div className="point-why small">{p.why}</div>}
        <div className="badges">
          {p.fromReply && <span className="tag tag-reply">From client reply</span>}
          {p.userConfirmed && <span className="tag tag-user">Confirmed by you</span>}
          {p.edited && !p.userConfirmed && <span className="tag tag-user">Edited</span>}
          <span className="src small muted">{p.source === "llm" ? "AI, verified" : p.source === "rules" ? "rules" : p.source === "reply" ? "client reply" : "you"}</span>
        </div>
      </div>
      {p.label === "missing" ? (
        <form
          className="answer"
          onSubmit={(e) => {
            e.preventDefault();
            onAnswer(answer);
            setAnswer("");
          }}
        >
          <input value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Client answered? Add it here" aria-label={`Answer for ${dim.name}`} />
          <button type="submit" className="small-btn">
            Add
          </button>
        </form>
      ) : (
        <div className="point-tools">
          <select
            value={p.label}
            aria-label="Change label"
            onChange={(e) => onRelabel(e.target.value as "confirmed" | "unclear")}
          >
            <option value="confirmed">Confirmed</option>
            <option value="unclear">Unclear</option>
          </select>
          <button className="icon" title="Edit" aria-label="Edit point" type="button" onClick={() => { setDraft(p.claim); setEditing(true); }}>
            ✎
          </button>
          <button className="icon" title="Delete" aria-label="Delete point" type="button" onClick={onRemove}>
            ✕
          </button>
        </div>
      )}
    </div>
  );
}
