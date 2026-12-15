"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { AnalysisResult, AuditResult, DimensionId, Label, Message, Point, ThreadKind } from "@/lib/types";
import { DIM, DIMENSIONS } from "@/lib/dimensions";
import { MAX_INPUT } from "@/lib/analyze";
import { analyzeInput, checkInput, defaultClient, MAX_THREAD, type ThreadOptions } from "@/lib/thread/analyze";
import { splitThread } from "@/lib/thread/split";
import { addMissing, isConflict, rankQuestions, readiness } from "@/lib/compose/assemble";
import {
  TBC,
  briefMarkdown,
  briefPlainText,
  composeBrief,
  composeChecklist,
  questionsMessage,
} from "@/lib/compose/brief";
import { maskNames, maskPII } from "@/lib/pii";
import { applyReply, changeCount, type ChangeLogEntry } from "@/lib/compose/resolve";
import { clipSegments, segmentText, type Segment } from "./highlight";
import { readDocument } from "./upload";
import { SAMPLES } from "./samples";
import { postOrLocal } from "./api";
import { AuditForm, AuditView } from "./BriefAudit";

type Tab = "brief" | "checklist" | "questions";
type MobileTab = "review" | "spec" | "ask" | "reply";

const REPO_URL = "https://github.com/Klkboss/clearspec";
const COVERAGE_ORDER: Label[] = ["confirmed", "unclear", "missing"];

const LABEL_TEXT: Record<Label, string> = { confirmed: "Confirmed", unclear: "Unclear", missing: "Missing", superseded: "Superseded" };
const KIND_TEXT: Record<ThreadKind, string> = { whatsapp: "WhatsApp thread", email: "Email thread", plain: "Thread", document: "Document" };
const isNamed = (k?: ThreadKind) => k === "whatsapp" || k === "email";

const MARK_TITLE = {
  confirmed: "Confirmed: click to see the point",
  unclear: "Unclear: click to see why",
  conflict: "Conflict: two wishes clash; click to see the question",
  superseded: "Superseded: a later message replaced this; click to see the point",
};

function Tag({ label }: { label: Label | "tbc" | "conflict" }) {
  const text = label === "tbc" ? TBC : label === "conflict" ? "Conflict" : LABEL_TEXT[label];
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
  // Thread input: blank-line threads need the toggle; the client is a sender the user can change; an uploaded file's name.
  const [plain, setPlain] = useState(false);
  const [client, setClient] = useState<string | null>(null);
  const [docName, setDocName] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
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
  const [mobileTab, setMobileTab] = useState<MobileTab>("review");
  const [toast, setToast] = useState<string | null>(null);
  const [showDebug, setShowDebug] = useState(false);
  const [maskedCount, setMaskedCount] = useState(0);
  const [reply, setReply] = useState("");
  const [resolving, setResolving] = useState(false);
  const [changeLog, setChangeLog] = useState<ChangeLogEntry[]>([]);
  // State from just before the last reply was applied; null hides the Undo button.
  const [auditMode, setAuditMode] = useState(false);
  const [audit, setAudit] = useState<{ result: AuditResult; masked: number } | null>(null);
  const [undo, setUndo] = useState<{ points: Point[]; overrides: typeof overrides; changeLog: ChangeLogEntry[] } | null>(null);
  const originalRef = useRef<HTMLDivElement>(null);

  // Everything downstream of the points is recomputed by code, never by the model.
  const questions = useMemo(() => rankQuestions(points), [points]);
  const ready = useMemo(() => readiness(points), [points]);
  const fields = useMemo(() => composeBrief(points, overrides), [points, overrides]);
  const checklist = useMemo(() => composeChecklist(points), [points]);
  const segments = useMemo(() => (result ? segmentText(result.original, points) : []), [result, points]);
  const detected = useMemo(() => splitThread(input.trim(), { plain, document: docName ?? undefined }), [input, plain, docName]);
  const senders = useMemo(() => [...new Set((detected?.messages ?? []).map((m) => m.sender).filter((x): x is string => !!x))], [detected]);
  const chosenClient = isNamed(detected?.kind) ? (client && senders.includes(client) ? client : defaultClient(senders)) : null;
  const inputLimit = detected ? MAX_THREAD : MAX_INPUT;
  // One meter cell per spec dimension, strongest state first (as in the design).
  const coverage = useMemo(
    () =>
      DIMENSIONS.map((d): Label => {
        const ps = points.filter((p) => p.dimension === d.id);
        return ps.some((p) => p.label === "confirmed") ? "confirmed" : ps.some((p) => p.label === "unclear") ? "unclear" : "missing";
      }).sort((a, b) => COVERAGE_ORDER.indexOf(a) - COVERAGE_ORDER.indexOf(b)),
    [points],
  );

  useEffect(() => {
    if (!messageEdited) setMessage(questionsMessage(questions));
  }, [questions, messageEdited]);

  // The button that started the analysis is gone, so move focus to the review's heading.
  useEffect(() => {
    if (result) document.querySelector<HTMLElement>(".desk-title")?.focus({ preventScroll: true });
  }, [result]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 1800);
    return () => clearTimeout(t);
  }, [toast]);

  const updatePoints = (next: Point[]) => setPoints(addMissing(next));

  /** Runs the pipeline on the server (or in the browser if it can't answer); null means an input error was shown. */
  const fetchAnalysis = (text: string, thread?: ThreadOptions) =>
    postOrLocal<AnalysisResult>(thread ? { text, thread } : { text }, () => analyzeInput(text, thread), setError);

  async function run(source = input) {
    const raw = source.trim();
    if (!raw) {
      setError("Paste a project request first.");
      return;
    }
    const topts: ThreadOptions = { plain, document: docName ?? undefined, client: chosenClient };
    const split = splitThread(raw, topts);
    if (!split && raw.length > MAX_INPUT) {
      setError(
        `That's ${raw.length.toLocaleString()} characters; the limit is ${MAX_INPUT.toLocaleString()} for a single request. For a longer email or WhatsApp thread, paste it with its headers, tick “This is a thread”, or upload the document.`,
      );
      return;
    }
    const inputError = checkInput(raw, topts);
    if (inputError) return setError(inputError);
    setError(null);
    setLoading(true);
    // Names are masked first (they are known exactly from the headers), then emails and phone numbers.
    const names = mask && split && isNamed(split.kind) ? maskNames(raw, [...new Set(split.messages.map((m) => m.sender).filter((x): x is string => !!x))], topts.client ?? null) : null;
    const { text, count } = mask ? maskPII(names?.text ?? raw) : { text: raw, count: 0 };
    setMaskedCount(count + (names?.count ?? 0));
    const res = await fetchAnalysis(text, split ? { ...topts, client: names ? names.client : topts.client } : undefined);
    if (!res) return setLoading(false);
    setResult(res);
    setPoints(res.points);
    setOverrides({});
    setMessageEdited(false);
    setActive(null);
    setChangeLog([]);
    setUndo(null);
    setReply("");
    setTab("brief");
    setMobileTab("review");
    setLoading(false);
    window.scrollTo({ top: 0 });
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setReading(true);
    try {
      setInput(await readDocument(file));
      setDocName(file.name);
    } catch (e) {
      setError(`Couldn't read that file: ${(e as Error).message}`);
    } finally {
      setReading(false);
    }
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
    const changed = changeCount(out.log);
    // "open" entries are logged but change nothing, so they don't earn an Undo.
    if (changed) setUndo({ points, overrides, changeLog });
    updatePoints(out.points);
    setChangeLog((l) => [...l, ...out.log]);
    setReply("");
    setToast(
      changed
        ? `${changed} point${changed > 1 ? "s" : ""} updated from the reply`
        : "Nothing in the reply confirms an open point yet",
    );
  }

  function undoReply() {
    if (!undo) return;
    setPoints(undo.points);
    setOverrides(undo.overrides);
    setChangeLog(undo.changeLog);
    setUndo(null);
    setToast("Reply undone");
  }

  // Mobile tab bar: jump to a part of the stacked page; Spec and Ask also pick the panel tab.
  function goMobile(t: MobileTab) {
    setMobileTab(t);
    if (t === "spec") setTab("brief");
    if (t === "ask") setTab("questions");
    document.getElementById(t === "ask" ? "spec" : t)?.scrollIntoView({ behavior: "smooth", block: "start" });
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
  const REVIEW_ORDER: Label[] = ["unclear", "confirmed", "superseded", "missing"];
  const isHovered = (ids: string[]) => ids.some((id) => hover.includes(id));

  // ↑/↓ or j/k step through the points in the order they are shown; Esc clears.
  function onReviewKey(e: React.KeyboardEvent) {
    if ((e.target as HTMLElement).closest("input, select, textarea")) return;
    const order = REVIEW_ORDER.flatMap(byLabel);
    if (e.key === "Escape") return setActive(null);
    // c / u relabel the selected point, like the Confirmed/Unclear menu on the note.
    const current = points.find((p) => p.id === active);
    if ((e.key === "c" || e.key === "u") && current && current.label !== "missing") {
      e.preventDefault();
      return relabel(current.id, e.key === "c" ? "confirmed" : "unclear");
    }
    const step = e.key === "ArrowDown" || e.key === "j" ? 1 : e.key === "ArrowUp" || e.key === "k" ? -1 : 0;
    if (!step || !order.length) return;
    e.preventDefault();
    const i = order.findIndex((p) => p.id === active);
    const next = order[Math.min(order.length - 1, Math.max(0, i < 0 ? 0 : i + step))];
    selectPoint(next.id);
    document.querySelector<HTMLElement>(`#pt-${CSS.escape(next.id)} .point-main`)?.focus({ preventScroll: true });
  }

  const counts = { confirmed: byLabel("confirmed").length, unclear: byLabel("unclear").length, missing: byLabel("missing").length, superseded: byLabel("superseded").length };
  const msgOf = (n?: number): Message | undefined => (n ? result?.thread?.messages[n - 1] : undefined);
  const fromLine = (m: Message, part?: number) => `message ${m.n}${part ? ` · part ${part}` : ""}${m.sender ? `, ${m.sender}` : ""}${m.time ? `, ${m.time}` : ""}`;
  /** "From message 3, Priya, 10:15 AM", or for a proposal the client acknowledged, where it was made and agreed. */
  const provenance = (p: Point) => {
    const m = msgOf(p.message);
    if (!m) return undefined;
    return p.agreedIn ? `Proposed in ${fromLine(m, p.part)} · agreed in message ${p.agreedIn}: “${p.ackQuote?.text}”` : `From ${fromLine(m, p.part)}`;
  };
  const marks = (segs: Segment[]) =>
    segs.map((s) =>
      s.label ? (
        <mark
          key={s.start}
          className={`hl hl-${s.label} ${s.pointIds.includes(active ?? "") ? "hl-active" : ""} ${isHovered(s.pointIds) ? "hl-hover" : ""}`}
          data-pids={s.pointIds.join(" ")}
          onMouseEnter={() => setHover(s.pointIds)}
          onMouseLeave={() => setHover([])}
          onFocus={() => setHover(s.pointIds)}
          onBlur={() => setHover([])}
          onClick={() => selectPoint(s.pointIds[0])}
          title={MARK_TITLE[s.label]}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key !== "Enter" && e.key !== " ") return;
            e.preventDefault();
            selectPoint(s.pointIds[0]);
          }}
        >
          {s.text}
          <span className="sr-only"> ({s.label})</span>
        </mark>
      ) : (
        <span key={s.start}>{s.text}</span>
      ),
    );
  const title = fields.find((f) => f.dimension === 1)?.values[0] ?? "Client request";
  const footer = (
    <footer className="foot">
      ClearSpec · Team Nova · The AI only proposes points; code checks every quote against your request, and the spec
      is written from confirmed points only. Your request is not stored.
    </footer>
  );

  return (
    <div className={`app ${result || audit ? "app-review" : "app-start"}`}>
      <header className="topbar">
        <div className="logo">
          <span className="logo-mark" aria-hidden="true">
            C
          </span>
          <h1>
            Clear<span>Spec</span>
          </h1>
        </div>
        {result ? (
          <>
            <div
              className="meter"
              role="img"
              aria-label={`Readiness: ${ready} of 12 spec dimensions confirmed, ${coverage.filter((c) => c === "unclear").length} unclear, ${coverage.filter((c) => c === "missing").length} missing${changeCount(changeLog) > 0 ? `; ${changeCount(changeLog)} from the client's reply` : ""}`}
            >
              <div className="meter-num">
                {ready}
                <small>/12</small>
              </div>
              <div>
                <div className="meter-cells" aria-hidden="true">
                  {coverage.map((s, i) => (
                    <span key={i} className={`cell cell-${s}`} />
                  ))}
                </div>
                <div className="meter-label">
                  spec dimensions confirmed
                  {changeCount(changeLog) > 0 && ` · +${changeCount(changeLog)} from the client's reply`}
                </div>
              </div>
            </div>
            <button type="button" onClick={() => setResult(null)}>
              New request
            </button>
          </>
        ) : audit ? (
          <button type="button" onClick={() => setAudit(null)}>
            New audit
          </button>
        ) : (
          <nav className="toplinks">
            <a href="#how">How it works</a>
            <a href={`${REPO_URL}#evaluation`}>Evaluation</a>
            <a href={REPO_URL}>GitHub</a>
          </nav>
        )}
      </header>

      {audit && <AuditView result={audit.result} maskedCount={audit.masked} onCopy={doCopy} footer={footer} />}

      {!result && !audit && (
        <main className="start">
          <div className="hero">
            <div className="pitch">
              <p className="eyebrow">For freelancers &amp; small studios</p>
              <h2 className="headline">
                Vague request in.
                <br />
                <em>Honest spec</em> out.
              </h2>
              <p className="lede">
                Paste what the client sent. ClearSpec marks what they actually said, what they left fuzzy and what they never
                mentioned. Then it drafts the spec and the questions to send back. It never fills a gap with a guess.
              </p>
              <ul className="key">
                <li>
                  <span className="key-word">
                    <span className="hl hl-confirmed">menu page</span>
                  </span>
                  <Tag label="confirmed" />
                  stated by the client, quoted word for word
                </li>
                <li>
                  <span className="key-word">
                    <span className="hl hl-unclear">premium</span>
                  </span>
                  <Tag label="unclear" />
                  said, but too vague to build or price
                </li>
                <li>
                  <span className="key-word">
                    <span className="caret-inline">‸</span> deadline
                  </span>
                  <Tag label="missing" />
                  never mentioned, so it becomes a question
                </li>
              </ul>
            </div>

            <div className="paste-col">
            <div className="mode-switch" role="tablist" aria-label="What to check">
              <button type="button" role="tab" aria-selected={!auditMode} onClick={() => setAuditMode(false)}>
                Mark up a request
              </button>
              <button type="button" role="tab" aria-selected={auditMode} onClick={() => setAuditMode(true)}>
                Audit a brief
              </button>
            </div>
            {auditMode ? (
              <AuditForm
                onResult={(r, masked) => {
                  setAudit({ result: r, masked });
                  window.scrollTo({ top: 0 });
                }}
              />
            ) : (
            <section className="paste" aria-label="Paste request">
              <div className="paste-head">
                <label htmlFor="req" className="eyebrow">
                  The client&apos;s request
                </label>
                <span className={`count ${input.length > inputLimit ? "over" : ""}`}>
                  {input.length} / {inputLimit}
                </span>
              </div>
              <textarea
                id="req"
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  if (!e.target.value) setDocName(null);
                }}
                placeholder={"Paste an email, WhatsApp message or Upwork brief, or a whole thread…\ne.g. “Build a modern website quickly”"}
                rows={6}
              />
              <div className="thread-opts">
                <label className="chip upload">
                  {reading ? "Reading file…" : "Upload PDF, DOCX or TXT"}
                  <input
                    type="file"
                    className="sr-only"
                    accept=".pdf,.docx,.txt"
                    disabled={loading || reading}
                    onChange={(e) => {
                      onFile(e.target.files?.[0]);
                      e.target.value = ""; // choosing the same file again still reads it
                    }}
                  />
                </label>
                <label className="switch">
                  <input type="checkbox" role="switch" checked={plain} onChange={(e) => setPlain(e.target.checked)} />
                  This is a thread (blank lines separate messages)
                </label>
              </div>
              {detected && (
                <p className="detected">
                  {KIND_TEXT[detected.kind]} · {detected.messages.length} {detected.kind === "document" ? "parts" : "messages"}
                  {docName && ` · from ${docName}`}
                  {isNamed(detected.kind) && senders.length > 0 && (
                    <>
                      {" · "}
                      <label>
                        Client:{" "}
                        <select value={chosenClient ?? ""} onChange={(e) => setClient(e.target.value)}>
                          {senders.map((x) => (
                            <option key={x}>{x}</option>
                          ))}
                        </select>
                      </label>
                    </>
                  )}
                </p>
              )}
              <div className="samples">
                <span className="muted small">Try a sample:</span>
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
              <div className="paste-foot">
                <label className="switch">
                  <input type="checkbox" role="switch" checked={mask} onChange={(e) => setMask(e.target.checked)} />
                  Mask emails &amp; phone numbers
                </label>
                <button className="primary" onClick={() => run()} disabled={loading} type="button">
                  {loading ? "Marking up…" : "Mark up request →"}
                </button>
              </div>
              {error && (
                <p className="error" role="alert">
                  {error}
                </p>
              )}
            </section>
            )}
            </div>
          </div>

          <section className="steps" id="how" aria-label="How it works">
            {[
              ["01 · Paste", "One request", "English, Hinglish or a mix. Contact details are masked before analysis."],
              ["02 · Mark up", "Every claim is quoted", "Code checks each quote against the text. Nothing unquoted can be Confirmed."],
              ["03 · Correct", "You stay the editor", "Relabel, edit, or add what the client told you on a call."],
              ["04 · Send", "Spec + questions", "Copy the spec and 5–7 ranked questions, ready to send."],
            ].map(([n, h, p]) => (
              <div key={n}>
                <p className="step-n">{n}</p>
                <h3>{h}</h3>
                <p>{p}</p>
              </div>
            ))}
          </section>
        </main>
      )}

      {result && (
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
            <p className="kbd-hint">
              <kbd>J</kbd> / <kbd>K</kbd> move · <kbd>C</kbd> confirm · <kbd>U</kbd> mark unclear · <kbd>Esc</kbd> deselect
            </p>
          </div>

          {showDebug && (
            <div className="card debug">
              <b>Discarded by the quote verifier</b>
              {result.discarded.length === 0 ? (
                <p className="muted small">Nothing was discarded: every proposed quote was found in the request.</p>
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
                  <p className="eyebrow">The request, marked up</p>
                  <h2 className="desk-title" tabIndex={-1}>
                    {title}
                  </h2>
                </div>
                <p className="counts">
                  <span className="tag tag-confirmed">{counts.confirmed} confirmed</span>{" "}
                  <span className="tag tag-unclear">{counts.unclear} unclear</span>{" "}
                  <span className="tag tag-missing">{counts.missing} missing</span>
                  {counts.superseded > 0 && (
                    <>
                      {" "}
                      <span className="tag tag-superseded">{counts.superseded} superseded</span>
                    </>
                  )}
                </p>
              </div>

              <div className="desk-body">
                <section className="doc" aria-label="Original request">
                  <div className="doc-meta">
                    <span>
                      {result.thread
                        ? `${KIND_TEXT[result.thread.kind]} · ${result.thread.messages.length} ${result.thread.kind === "document" ? "parts" : "messages"}${result.thread.client ? ` · client: ${result.thread.client}` : ""}`
                        : `Pasted request · ${result.original.length} characters`}
                    </span>
                    <span>
                      {maskedCount} {result.thread ? "name or contact detail" : "contact detail"}
                      {maskedCount === 1 ? "" : "s"} masked
                    </span>
                  </div>
                  <div className="original" ref={originalRef}>
                    {result.thread ? (
                      <ol className="timeline">
                        {result.thread.messages.map((m) => (
                          <li key={m.n} id={`msg-${m.n}`} className={m.fromClient ? "msg" : "msg msg-other"}>
                            <p className="msg-head">
                              <span className="msg-n">{m.n}</span>
                              <span>
                                {m.sender ?? (isNamed(result.thread!.kind) ? "Unknown sender (quoted)" : `Message ${m.n}`)}
                                {m.time && ` · ${m.time}`}
                              </span>
                              {isNamed(result.thread!.kind) && (
                                <span className={`tag ${m.fromClient ? "tag-confirmed" : "tag-tbc"}`}>{m.fromClient ? "Client" : "Not the client"}</span>
                              )}
                            </p>
                            <div className="msg-body">{marks(clipSegments(segments, m.start, m.end))}</div>
                          </li>
                        ))}
                      </ol>
                    ) : (
                      marks(segments)
                    )}
                  </div>
                  {counts.missing > 0 && (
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
                            onFocus={() => setHover([p.id])}
                            onBlur={() => setHover([])}
                          >
                            <span aria-hidden="true">‸</span>
                            <span className="sr-only">Missing: </span> {DIM[p.dimension].briefField}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  <p className="legend">
                    <span className="hl hl-confirmed">confirmed</span> <span className="hl hl-unclear">unclear</span>{" "}
                    <span className="hl hl-conflict">conflict</span>{" "}
                    {result.thread && (
                      <>
                        <span className="hl hl-superseded">superseded</span>{" "}
                      </>
                    )}
                    <span className="caret-inline">‸ missing</span> · click a mark to
                    jump to its note, or hover to see it
                  </p>
                </section>

                <section className="notes" aria-label="Review" onKeyDown={onReviewKey}>
                  {REVIEW_ORDER.flatMap(byLabel).map((p) => (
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
                      prov={provenance(p)}
                      replacedBy={p.supersededBy ? points.find((q) => q.id === p.supersededBy) : undefined}
                      onJump={selectPoint}
                    />
                  ))}
                </section>
              </div>

              <section className="resolve" id="reply" aria-label="Client reply">
                <p className="eyebrow">Resolve</p>
                <h2>The client replied?</h2>
                <p className="muted small">
                  Paste their answer. It goes through the same checks: only points their reply clearly confirms move to Confirmed,
                  and the spec and questions update.
                </p>
                <textarea
                  aria-label="Client reply"
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  placeholder="e.g. The deadline is 1 November 2027 and the budget is ₹40,000."
                  rows={3}
                />
                <div className="btns">
                  <button className="accent" type="button" onClick={resolveReply} disabled={resolving}>
                    {resolving ? "Checking reply…" : "Apply reply"}
                  </button>
                  {undo && (
                    <button type="button" onClick={undoReply} disabled={resolving}>
                      Undo
                    </button>
                  )}
                </div>
                {error && (
                  <p className="error" role="alert">
                    {error}
                  </p>
                )}
                {changeLog.length > 0 && (
                  <div className="changelog">
                    <p className="eyebrow">Change log</p>
                    <ul>
                      {changeLog.map((c, i) => (
                        <li key={i}>
                          <span>
                            {c.beforeLabel && <><Tag label={c.beforeLabel} /> → </>}
                            {c.kind === "open" ? <span className="tag tag-tbc">Still open</span> : <Tag label="confirmed" />}
                          </span>
                          <span>
                            <button type="button" className="link" onClick={() => selectPoint(c.pointId)}>
                              {DIM[c.dimension].name}
                            </button>
                            : {c.kind === "added" ? <>added <b>{c.after}</b></> : c.kind === "upgraded" ? <>{c.before} → <b>{c.after}</b></> : c.before}{" "}
                            <span className="muted">(client: “{c.replyQuote}”)</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>
              {footer}
            </div>

            <aside className="spec" id="spec" aria-label="Spec, checklist and questions">
              <div className="tabs" role="tablist">
                {(["brief", "checklist", "questions"] as Tab[]).map((t) => (
                  <button
                    key={t}
                    role="tab"
                    aria-selected={tab === t}
                    aria-label={t === "questions" ? `Questions, ${questions.length} open` : undefined}
                    className={tab === t ? "tab on" : "tab"} onClick={() => setTab(t)} type="button">
                    {t === "brief" ? "Spec" : t === "checklist" ? "Checklist" : "Questions"}
                    {t === "questions" && <span className="tag tag-missing">{questions.length}</span>}
                  </button>
                ))}
              </div>

              <div className="spec-body">
                {tab === "brief" && (
                  <>
                    <h2 className="spec-title">Project spec · draft</h2>
                    <p className="muted small">Written by code from confirmed points only. Click any field to edit.</p>
                    {ready === 0 && (
                      <p className="tbc-box">Nothing in the request is confirmed yet. Send the questions, or add what the client told you in the review notes.</p>
                    )}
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
                          <div className="field-val">
                            <textarea
                              className={`field-input ${!f.override && !f.values.length ? "is-tbc" : ""}`}
                              value={f.override ?? f.values.join("; ")}
                              placeholder={TBC}
                              rows={1}
                              onChange={(e) => {
                                const v = e.target.value;
                                setOverrides(({ [f.dimension]: _, ...rest }) => (v.trim() ? { ...rest, [f.dimension]: v } : rest));
                              }}
                              aria-label={f.field}
                            />
                            {!f.override && f.sourceIds.length > 0 && (
                              <div className="prov">
                                from{" "}
                                {points
                                  .filter((p) => f.sourceIds.includes(p.id))
                                  .map((p) => (
                                    <button
                                      key={p.id}
                                      type="button"
                                      className={`link prov-link ${hover.includes(p.id) ? "prov-hover" : ""}`}
                                      title={`Show the point: ${p.claim}`}
                                      aria-label={`Source for ${f.field}: ${p.replyQuote ? `client reply, ${p.replyQuote.text}` : p.quote ? p.quote.text : "your answer"}`}
                                      onClick={() => selectPoint(p.id)}
                                      onMouseEnter={() => setHover([p.id])}
                                      onMouseLeave={() => setHover([])}
                                      onFocus={() => setHover([p.id])}
                                      onBlur={() => setHover([])}
                                    >
                                      {p.replyQuote ? `client reply “${p.replyQuote.text}”` : p.quote ? `“${p.quote.text}”` : "your answer"}
                                      {p.message && ` · message ${p.message}${p.part ? ` · part ${p.part}` : ""}`}
                                    </button>
                                  ))}
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}

                {tab === "checklist" && (
                  <>
                    <h2 className="spec-title">Checklist</h2>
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
                  </>
                )}

                {tab === "questions" && (
                  <>
                    <h2 className="spec-title">Questions for the client</h2>
                    <p className="muted small">Ranked by what blocks your estimate. P1 blocks scope or the estimate · P2 affects cost · P3 is a preference.</p>
                    {questions.length === 0 && <p className="tbc-box">No open questions: nothing in the review is unclear or missing.</p>}
                    <ol className="qlist">
                      {questions.map((q, i) => {
                        const lead = points.find((p) => q.pointIds.includes(p.id));
                        return (
                          <li key={q.id}>
                            <span className="q-num">{String(i + 1).padStart(2, "0")}</span>
                            <span className={`prio p${q.priority}`}>P{q.priority}</span>
                            <div>
                              <p className="q-text">{q.text}</p>
                              <p className="q-meta">
                                {lead && isConflict(lead) ? "Conflict" : lead ? LABEL_TEXT[lead.label] : "Open"} · {DIM[q.dimension].briefField}
                              </p>
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                    <label className="eyebrow" htmlFor="msg">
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
                  </>
                )}
              </div>

              <div className="spec-actions">
                {tab === "brief" && (
                  <>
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
                  </>
                )}
                {tab === "checklist" && (
                  <button type="button" onClick={() => doCopy(checklist.map((c) => `- [ ] ${c.text}`).join("\n") || "- [ ] To be confirmed", "Checklist")}>
                    Copy checklist
                  </button>
                )}
                {tab === "questions" && (
                  <>
                    <button className="primary" type="button" onClick={() => doCopy(message, "Questions")}>
                      Copy questions
                    </button>
                    {messageEdited && (
                      <button type="button" className="link" onClick={() => setMessageEdited(false)}>
                        Reset edits
                      </button>
                    )}
                  </>
                )}
              </div>
            </aside>
          </main>

          <nav className="tabbar" aria-label="Sections">
            {(
              [
                ["review", "✎", "Review"],
                ["spec", "▤", "Spec"],
                ["ask", "?", `Ask · ${questions.length}`],
                ["reply", "↩", "Reply"],
              ] as [MobileTab, string, string][]
            ).map(([k, icon, label]) => (
              <button key={k} type="button" className={mobileTab === k ? "on" : ""} aria-current={mobileTab === k ? "true" : undefined} onClick={() => goMobile(k)}>
                <span aria-hidden="true">{icon}</span>
                {label}
              </button>
            ))}
          </nav>
        </>
      )}

      {!result && !audit && footer}

      <div role="status">{toast && <div className="toast">{toast}</div>}</div>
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
  prov,
  replacedBy,
  onJump,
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
  /** Thread input: which message the point came from. */
  prov?: string;
  /** The newer point that superseded this one. */
  replacedBy?: Point;
  onJump: (id: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(p.claim);
  const [answer, setAnswer] = useState("");
  const dim = DIMENSIONS.find((d) => d.id === p.dimension)!;
  const conflict = p.label === "unclear" && isConflict(p);

  return (
    <div
      id={`pt-${p.id}`}
      className={`point point-${conflict ? "conflict" : p.label} ${active ? "point-active" : ""} ${hovered ? "point-hover" : ""}`}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
    >
      <div
        className="point-main"
        onClick={onSelect}
        role={p.quote ? "button" : undefined}
        tabIndex={p.quote ? 0 : -1}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
          e.preventDefault();
          onSelect();
        }}
        onFocus={() => onHover(true)}
        onBlur={() => onHover(false)}
      >
        <div className="point-head">
          <Tag label={conflict ? "conflict" : p.label} />
          <span className="point-dim">{dim.briefField}</span>
        </div>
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
        {prov && <div className="point-prov">{prov}</div>}
        {p.why && <div className="point-why">{p.why}</div>}
        <div className="badges">
          {p.fromReply && <span className="tag tag-reply">From client reply</span>}
          {p.userConfirmed && <span className="tag tag-user">Confirmed by you</span>}
          {p.edited && !p.userConfirmed && <span className="tag tag-user">Edited</span>}
          <span className="src">
            {p.source === "llm" ? "AI proposed · quote verified" : p.source === "rules" ? "rules" : p.source === "reply" ? "client reply" : "you"}
          </span>
        </div>
      </div>
      {/* Outside .point-main: that area is itself a button, and buttons must not nest. */}
      {replacedBy && (
        <button type="button" className="link small replaced" onClick={() => onJump(replacedBy.id)}>
          Replaced by message {replacedBy.message}: “{replacedBy.quote?.text}”
        </button>
      )}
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
          <select value={p.label} aria-label={`Change label: ${dim.briefField}`} onChange={(e) => onRelabel(e.target.value as "confirmed" | "unclear")}>
            <option value="confirmed">Confirmed</option>
            <option value="unclear">Unclear</option>
            {p.label === "superseded" && (
              <option value="superseded" disabled>
                Superseded
              </option>
            )}
          </select>
          <button
            className="small-btn"
            title="Edit"
            aria-label={`Edit point: ${dim.briefField}`}
            type="button"
            onClick={() => {
              setDraft(p.claim);
              setEditing(true);
            }}
          >
            Edit
          </button>
          <button className="small-btn" title="Dismiss" aria-label={`Dismiss point: ${dim.briefField}`} type="button" onClick={onRemove}>
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}
