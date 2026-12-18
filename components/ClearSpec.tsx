"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { AnalysisResult, AuditResult, DimensionId, Label, Message, Point, Question, ThreadKind } from "@/lib/types";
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
  fieldText,
  composeChecklist,
  questionsMessage,
} from "@/lib/compose/brief";
import { maskNames, maskPII } from "@/lib/pii";
import { applyReply, changeCount, logLine, logText, type ChangeLogEntry } from "@/lib/compose/resolve";
import { clipSegments, segmentText, type Segment } from "./highlight";
import { readDocument } from "./upload";
import { SAMPLES } from "./samples";
import { IN_BROWSER, maskedOver, postOrLocal, tooShort } from "./api";
import { useSessionSnapshot } from "./session";
import { AuditForm, AuditView } from "./BriefAudit";
import { GUIDE_SEEN, Guide, tip } from "./Guide";

type Tab = "brief" | "checklist" | "questions";
type MobileTab = "review" | "spec" | "ask" | "reply";
type View = "start" | "result" | "audit";

const REPO_URL = "https://github.com/Klkboss/clearspec";
const COVERAGE_ORDER: Label[] = ["confirmed", "unclear", "missing"];

const LABEL_TEXT: Record<Label, string> = { confirmed: "Confirmed", unclear: "Unclear", missing: "Missing", superseded: "Superseded" };
const KIND_TEXT: Record<ThreadKind, string> = { whatsapp: "WhatsApp thread", email: "Email thread", plain: "Thread", document: "Document" };
const isNamed = (k?: ThreadKind) => k === "whatsapp" || k === "email";
const countOf = (n: number, k: ThreadKind) => `${n} ${k === "document" ? "part" : "message"}${n === 1 ? "" : "s"}`;

// The rules read English and Hinglish. Mostly another script, or many words and almost none of these, means most points will read as Missing.
const COMMON = /^(?:the|a|an|and|or|to|for|of|in|on|with|is|are|be|we|i|my|our|you|it|this|need|want|by|hai|hain|ka|ki|ke|ko|aur|chahiye|mujhe|hume|humein|mein|se|bhi)$/;
function otherLanguage(text: string) {
  const letters = text.match(/\p{L}/gu) ?? [];
  const latin = letters.filter((c) => /\p{Script=Latin}/u.test(c)).length;
  if (letters.length >= 10 && latin / letters.length < 0.5) return true;
  const words = text.toLowerCase().match(/[\p{L}']+/gu) ?? [];
  return words.length >= 12 && words.filter((w) => COMMON.test(w)).length / words.length < 0.05;
}

const MARK_TITLE = {
  confirmed: "Confirmed: click to see the point",
  unclear: "Unclear: click to see why",
  conflict: "Conflict: two wishes clash; click to see the question",
  superseded: "Superseded: a later message replaced this; click to see the point",
};

/** The label a point has after each kind of change log entry ("open" shows Still open instead). */
const AFTER_LABEL: Record<ChangeLogEntry["kind"], Label> = { upgraded: "confirmed", added: "confirmed", changed: "confirmed", removed: "superseded", hedged: "unclear", open: "unclear" };

function Tag({ label, focusable = true }: { label: Label | "tbc" | "conflict"; focusable?: boolean }) {
  const text = label === "tbc" ? TBC : label === "conflict" ? "Conflict" : LABEL_TEXT[label];
  return (
    <span className={`tag tag-${label}`} {...(label === "tbc" ? {} : tip(label, focusable))}>
      {text}
    </span>
  );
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
  // An object, so the same message twice (copy, copy) restarts its timer.
  const [toast, setToast] = useState<{ text: string } | null>(null);
  const say = (text: string) => setToast({ text });
  const [showDebug, setShowDebug] = useState(false);
  const [maskedCount, setMaskedCount] = useState(0);
  const [reply, setReply] = useState("");
  const [replyError, setReplyError] = useState<string | null>(null);
  // Set when the last reply was checked in the browser because the server failed; shown in the status line.
  const [replyFallback, setReplyFallback] = useState<string | null>(null);
  // The open in-app confirmation; `resolve` answers the await in the action that asked.
  const [ask, setAsk] = useState<{ message: string; yes: string; resolve: (ok: boolean) => void } | null>(null);
  const confirmInApp = (message: string, yes: string) => new Promise<boolean>((resolve) => setAsk({ message, yes, resolve }));
  const [resolving, setResolving] = useState(false);
  const [changeLog, setChangeLog] = useState<ChangeLogEntry[]>([]);
  // The replies applied so far (as checked, masked if masking is on); change log entries number them from 1.
  const [replies, setReplies] = useState<string[]>([]);
  const [auditMode, setAuditMode] = useState(false);
  const [auditBusy, setAuditBusy] = useState(false);
  const [audit, setAudit] = useState<{ result: AuditResult; masked: number } | null>(null);
  // State from just before the last reply was applied (and the points right after it); null hides the Undo button.
  const [undo, setUndo] = useState<{ points: Point[]; changeLog: ChangeLogEntry[]; replies: string[]; after: Point[] } | null>(null);
  // Which screen shows. Results are kept when going back, so Forward (or a new tab of the same session) brings them back.
  const [view, setView] = useState<View>("start");
  const originalRef = useRef<HTMLDivElement>(null);
  const [guide, setGuide] = useState(false);
  useEffect(() => {
    try {
      if (!localStorage.getItem(GUIDE_SEEN)) setGuide(true);
    } catch {
      // Storage blocked: skip the guide rather than show it on every visit.
    }
  }, []);
  function closeGuide() {
    setGuide(false);
    try {
      localStorage.setItem(GUIDE_SEEN, "1");
    } catch {}
  }

  useSessionSnapshot(
    "page-v2", // v2: change log entries carry reply offsets
    { view, input, plain, client, docName, mask, auditMode, result, points, overrides, message, messageEdited, maskedCount, reply, replyFallback, changeLog, replies, undo, audit, tab },
    (s) => {
      setView(s.view);
      setInput(s.input);
      setPlain(s.plain);
      setClient(s.client);
      setDocName(s.docName);
      setMask(s.mask);
      setAuditMode(s.auditMode);
      setResult(s.result);
      setPoints(s.points);
      setOverrides(s.overrides);
      setMessage(s.message);
      setMessageEdited(s.messageEdited);
      setMaskedCount(s.maskedCount);
      setReply(s.reply);
      setReplyFallback(s.replyFallback ?? null);
      setChangeLog(s.changeLog);
      setReplies(s.replies ?? []);
      setUndo(s.undo);
      setAudit(s.audit);
      setTab(s.tab);
    },
  );

  // Each result screen is a history entry, so the browser's Back button returns to the start page instead of leaving.
  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      setView((e.state?.view as View | undefined) ?? "start");
      setError(null);
    };
    addEventListener("popstate", onPop);
    return () => removeEventListener("popstate", onPop);
  }, []);

  function show(v: Exclude<View, "start">) {
    setView(v);
    history.pushState({ view: v }, "");
    window.scrollTo({ top: 0 });
  }
  // The same step as the browser's Back button, so the two agree.
  const backToStart = () => (history.state?.view ? history.back() : setView("start"));
  const reviewing = (view === "result" && !!result) || (view === "audit" && !!audit);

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

  /** Runs the pipeline on the server (or in the browser if it can't answer); null means an error was shown. */
  const fetchAnalysis = (text: string, thread: ThreadOptions | undefined, onError: (m: string) => void) =>
    postOrLocal<AnalysisResult>(thread ? { text, thread } : { text }, () => analyzeInput(text, thread), onError);

  // Work in the current review that a new analysis would replace.
  const hasWork = !!result && (changeLog.length > 0 || messageEdited || Object.keys(overrides).length > 0 || points.some((p) => p.edited));

  async function run(source = input) {
    const raw = source.trim();
    if (!raw) {
      setError("Paste a project request first.");
      return;
    }
    if (tooShort(raw)) return setError("That's too short to review. Paste the client's message: a sentence or more.");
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
    // Names are masked first (they are known exactly from the headers), then emails and phone numbers.
    const names = mask && split && isNamed(split.kind) ? maskNames(raw, [...new Set(split.messages.map((m) => m.sender).filter((x): x is string => !!x))], topts.client ?? null) : null;
    const { text, count } = mask ? maskPII(names?.text ?? raw) : { text: raw, count: 0 };
    // "Priya" → "Client" or "a@b.co" → "[email]" can push text that fit just over the limit.
    const limit = split ? MAX_THREAD : MAX_INPUT;
    if (text.length > limit)
      return setError(maskedOver("names and contact details", "text", text.length, limit));
    if (hasWork && !(await confirmInApp("Start a new review? The edits and replies in your current review will be replaced.", "Replace"))) return;
    setError(null);
    setLoading(true);
    setMaskedCount(count + (names?.count ?? 0));
    const res = await fetchAnalysis(text, split ? { ...topts, client: names ? names.client : topts.client } : undefined, setError);
    if (!res) return setLoading(false);
    setResult(res);
    setPoints(res.points);
    setOverrides({});
    setMessageEdited(false);
    setActive(null);
    setChangeLog([]);
    setReplies([]);
    setUndo(null);
    setReply("");
    setReplyError(null);
    setReplyFallback(null);
    setTab("brief");
    setMobileTab("review");
    setLoading(false);
    show("result");
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setReading(true);
    let text: string;
    try {
      text = await readDocument(file);
    } catch (e) {
      return setError((e as Error).message);
    } finally {
      setReading(false);
    }
    if (input.trim() && !(await confirmInApp(`Replace the text in the box with ${file.name}?`, "Replace"))) return;
    setInput(text);
    setDocName(file.name);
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
    if (!raw) return setReplyError("Paste the client's reply first.");
    if (raw.length > MAX_INPUT) return setReplyError(`That reply is ${raw.length.toLocaleString()} characters; the limit is ${MAX_INPUT.toLocaleString()}.`);
    const text = mask ? maskPII(raw).text : raw;
    if (text.length > MAX_INPUT) return setReplyError(maskedOver("contact details", "reply", text.length, MAX_INPUT));
    setResolving(true);
    setReplyError(null);
    const r = await fetchAnalysis(text, undefined, setReplyError);
    setResolving(false);
    if (!r) return;
    setReplyFallback(r.fallbackReason?.endsWith(IN_BROWSER) ? r.fallbackReason : null);
    const out = applyReply(points, r, replies.length + 1);
    const changed = changeCount(out.log);
    const next = addMissing(out.points);
    // "open" entries are logged but change nothing, so they don't earn an Undo.
    if (changed) setUndo({ points, changeLog, replies, after: next });
    setPoints(next);
    setChangeLog((l) => [...l, ...out.log]);
    // Kept only when something in it is marked: each entry's quote is in this text.
    if (out.log.length) setReplies((rs) => [...rs, r.original]);
    setReply("");
    say(
      changed
        ? `${changed} point${changed > 1 ? "s" : ""} updated from the reply`
        : "Nothing in the reply confirms an open point yet",
    );
  }

  async function undoReply() {
    if (!undo) return;
    // Spec edits (overrides) are not part of the reply, so Undo keeps them; changes to the points since the reply are asked about.
    if (
      JSON.stringify(points) !== JSON.stringify(undo.after) &&
      !(await confirmInApp("Undo the reply? Changes you made to the review after applying it will be undone too.", "Undo reply"))
    )
      return;
    setPoints(undo.points);
    setReplyFallback(null);
    setChangeLog(undo.changeLog);
    setReplies(undo.replies);
    setUndo(null);
    say("Reply undone");
  }

  // Mobile tab bar: jump to a part of the stacked page; Spec and Ask also pick the panel tab.
  function goMobile(t: MobileTab) {
    setMobileTab(t);
    if (t === "spec") setTab("brief");
    if (t === "ask") setTab("questions");
    document.getElementById(t === "ask" ? "spec" : t)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function doCopy(text: string, what: string) {
    say((await copy(text)) ? `${what} copied` : "Copy failed: select the text and copy it yourself");
  }

  function download() {
    if (!result) return;
    const blob = new Blob([briefMarkdown(fields, checklist, questions, result.original, changeLog.map(logLine))], { type: "text/markdown" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "project-brief.md";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function printSpec() {
    // Chrome names the saved PDF after the page title.
    const t = document.title;
    document.title = "project-spec";
    print();
    document.title = t;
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
  /** Reply n's text marked like the request: each change log quote links to the point it changed. */
  const replySegments = (text: string, n: number) =>
    segmentText(
      text,
      changeLog
        .filter((c) => c.reply === n)
        .map((c): Point => ({
          id: c.pointId,
          dimension: c.dimension,
          label: c.kind === "open" || c.kind === "hedged" ? "unclear" : c.kind === "removed" ? "superseded" : "confirmed",
          conflictWith: c.kind === "hedged" ? c.pointId : undefined,
          claim: c.after,
          quote: c.replyQuote,
          source: "reply",
          edited: false,
        })),
    );
  const title = fields.find((f) => f.dimension === 1)?.values[0] ?? "Client request";
  /** What a question asks about, as its review label: "Unclear", "Conflict"… */
  const qLabel = (q: Question) => {
    const lead = points.find((p) => q.pointIds.includes(p.id));
    return lead && isConflict(lead) ? "Conflict" : lead ? LABEL_TEXT[lead.label] : "Open";
  };
  const footer = (
    <footer className="foot">
      ClearSpec · Team Nova · The AI only proposes points; code checks every quote against your request, and the spec
      is written from confirmed points only. Your request is never stored on the server; this tab keeps your work until you close it.
    </footer>
  );

  return (
    <div className={`app ${reviewing ? "app-review" : "app-start"}`}>
      <header className="topbar">
        <div className="logo">
          <span className="logo-mark" aria-hidden="true">
            C
          </span>
          <h1>
            Clear<span>Spec</span>
          </h1>
        </div>
        {view === "result" && result ? (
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
            <div className="top-actions">
              <button type="button" className="link guide-link" onClick={() => setGuide(true)}>
              Show guide
            </button>
              <button type="button" onClick={backToStart} disabled={resolving}>
                New request
              </button>
            </div>
          </>
        ) : view === "audit" && audit ? (
          <div className="top-actions">
            <button type="button" className="link guide-link" onClick={() => setGuide(true)}>
              Show guide
            </button>
            <button type="button" onClick={backToStart}>
              New audit
            </button>
          </div>
        ) : (
          <nav className="toplinks">
            <button type="button" className="link guide-link" onClick={() => setGuide(true)}>
              Show guide
            </button>
            <a href="#how">How it works</a>
            <a href="/evaluation">Evaluation</a>
            <a href={REPO_URL}>GitHub</a>
          </nav>
        )}
      </header>

      {view === "audit" && audit && <AuditView result={audit.result} maskedCount={audit.masked} onCopy={doCopy} footer={footer} />}

      {!reviewing && (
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
              {/* Locked while a check runs, so its result can't land on the other mode. */}
              <button type="button" role="tab" aria-selected={!auditMode} disabled={loading || auditBusy} onClick={() => setAuditMode(false)}>
                Mark up a request
                <span className="mode-desc">Find what the client said, left vague or never mentioned.</span>
              </button>
              <button type="button" role="tab" aria-selected={auditMode} disabled={loading || auditBusy} onClick={() => setAuditMode(true)}>
                Audit a brief
                <span className="mode-desc">Check a written brief line by line against the client&apos;s words.</span>
              </button>
            </div>
            {auditMode ? (
              <AuditForm
                confirm={confirmInApp}
                onBusy={setAuditBusy}
                onResult={(r, masked) => {
                  setAudit({ result: r, masked });
                  show("audit");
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
                  {KIND_TEXT[detected.kind]} · {countOf(detected.messages.length, detected.kind)}
                  {docName && ` · from ${docName}`}
                  {isNamed(detected.kind) && senders.length > 0 && !chosenClient && <> · no message is from the client (every sender is “You”), so nothing can be Confirmed</>}
                  {isNamed(detected.kind) && chosenClient && (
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
                    onClick={async () => {
                      // Text the user typed or uploaded is replaced only after they agree; a sample's own text is not theirs.
                      const typed = input.trim() && !SAMPLES.some((x) => x.text === input.trim());
                      if (typed && !(await confirmInApp(`Replace the text in the box with the “${s.label}” sample?`, "Replace"))) return;
                      setInput(s.text);
                      setDocName(null);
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

      {view === "result" && result && (
        <>
          <div className="status" role="status">
            <div className="status-main">
              <span className={`mode mode-${result.mode}`}>{result.mode === "full" ? "AI + rules, verified" : "Rules-only mode"}</span>
              {result.fallbackReason && <span className="muted small">{result.fallbackReason}</span>}
              {replyFallback && <span className="muted small">Client reply: {replyFallback}</span>}
              {otherLanguage(result.original) && (
                <span className="note small">
                  ClearSpec reads English and Hinglish. This looks like another language, so points it can&apos;t read show as Missing: check them yourself.
                </span>
              )}
              {result.thread && isNamed(result.thread.kind) && !result.thread.messages.some((m) => m.fromClient) && (
                <span className="note small">No message in this thread is from the client, so nothing is Confirmed. Start a new request and pick the client.</span>
              )}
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
              <b>Discarded by the verifier</b>
              {result.discarded.length === 0 ? (
                <p className="muted small">Nothing was discarded: every proposed quote was found in the request, and every doubt names its vague words.</p>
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
                  <span className="tag tag-confirmed" {...tip("confirmed")}>{counts.confirmed} confirmed</span>{" "}
                  <span className="tag tag-unclear" {...tip("unclear")}>{counts.unclear} unclear</span>{" "}
                  <span className="tag tag-missing" {...tip("missing")}>{counts.missing} missing</span>
                  {counts.superseded > 0 && (
                    <>
                      {" "}
                      <span className="tag tag-superseded" {...tip("superseded")}>{counts.superseded} superseded</span>
                    </>
                  )}
                </p>
              </div>

              <div className="desk-body">
                <section className="doc" aria-label="Original request">
                  <div className="doc-meta">
                    <span>
                      {result.thread
                        ? `${KIND_TEXT[result.thread.kind]} · ${countOf(result.thread.messages.length, result.thread.kind)}${result.thread.client ? ` · client: ${result.thread.client}` : ""}`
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
                {replyError && (
                  <p className="error" role="alert">
                    {replyError}
                  </p>
                )}
                {changeLog.length > 0 && (
                  <div className="changelog">
                    {replies.map((text, i) => (
                      <div key={i} className="reply-text" aria-label={`Client reply ${i + 1}`}>
                        <p className="eyebrow">Client reply{replies.length > 1 ? ` ${i + 1}` : ""}</p>
                        <div className="original">{marks(replySegments(text, i + 1))}</div>
                      </div>
                    ))}
                    <p className="eyebrow">Change log</p>
                    <ul>
                      {changeLog.map((c, i) => (
                        <li key={i}>
                          <span>
                            {c.kind === "changed" || c.kind === "removed" ? (
                              <span className={`tag tag-${c.kind === "changed" ? "confirmed" : "tbc"}`}>{c.kind === "changed" ? "Changed" : "Removed"}</span>
                            ) : (
                              <>
                                {c.beforeLabel && <><Tag label={c.beforeLabel} /> → </>}
                                {c.kind === "open" ? <span className="tag tag-tbc">Still open</span> : <Tag label={AFTER_LABEL[c.kind]} />}
                              </>
                            )}
                          </span>
                          <span>
                            <button type="button" className="link" onClick={() => selectPoint(c.pointId)}>
                              {DIM[c.dimension].name}
                            </button>
                            : {logText(c)} <span className="muted">(client: “{c.replyQuote.text}”)</span>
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
                      <p className="tbc-box">No deliverables are confirmed yet. Send the questions, or add what the client told you in the review notes.</p>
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
                    {questions.length === 0 && <p className="tbc-box">No questions: everything is confirmed. Download the spec and send it to the client.</p>}
                    <ol className="qlist">
                      {questions.map((q, i) => (
                        <li key={q.id}>
                          <span className="q-num">{String(i + 1).padStart(2, "0")}</span>
                          <span className={`prio p${q.priority}`}>P{q.priority}</span>
                          <div>
                            <p className="q-text">{q.text}</p>
                            <p className="q-meta">
                              {qLabel(q)} · {DIM[q.dimension].briefField}
                            </p>
                          </div>
                        </li>
                      ))}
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
                    <button className="primary" type="button" onClick={() => doCopy(briefMarkdown(fields, checklist, questions, result.original, changeLog.map(logLine)), "Brief (Markdown)")}>
                      Copy brief (Markdown)
                    </button>
                    <button type="button" onClick={() => doCopy(briefPlainText(fields, checklist, changeLog.map(logLine)), "Brief (plain text)")}>
                      Copy as plain text
                    </button>
                    <button type="button" onClick={download}>
                      Download .md
                    </button>
                    <button type="button" onClick={printSpec}>
                      Download PDF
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
                    {message.trim() && (
                      <>
                        <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">
                          Send on WhatsApp
                        </a>
                        <a className="btn" href={`mailto:?subject=${encodeURIComponent(`Questions about your project: ${title}`)}&body=${encodeURIComponent(message)}`}>
                          Send by email
                        </a>
                      </>
                    )}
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

          {/* Download PDF prints this instead of the app (see @media print): the spec, checklist, questions and change log. */}
          <article className="print-only">
            <h2>Project spec · draft</h2>
            <p className="print-note">Built only from details the client stated or that you confirmed. “{TBC}” needs the client&apos;s answer.</p>
            <table>
              <tbody>
                {fields.map((f) => (
                  <tr key={f.dimension}>
                    <th>{f.field}</th>
                    <td>
                      {fieldText(f)}
                      {(f.override || f.values.length > 0) && (
                        <span className="print-label">
                          {" "}
                          [{f.override ? "Edited by you" : f.byYou ? "Confirmed by you" : f.fromReply ? "From client reply" : "From request"}]
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <h3>Deliverables checklist</h3>
            <ul>
              {checklist.length ? checklist.map((c) => <li key={c.id}>☐ {c.text}</li>) : <li>☐ {TBC}</li>}
            </ul>
            <h3>Questions for the client</h3>
            {questions.length ? (
              <ol>
                {questions.map((q) => (
                  <li key={q.id}>
                    {q.text} <span className="print-label">[P{q.priority} · {qLabel(q)} · {DIM[q.dimension].briefField}]</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p>No questions: everything is confirmed.</p>
            )}
            {changeLog.length > 0 && (
              <>
                <h3>Changes from the client&apos;s reply</h3>
                <ul>
                  {changeLog.map((c, i) => (
                    <li key={i}>{logLine(c)}</li>
                  ))}
                </ul>
              </>
            )}
          </article>
        </>
      )}

      {!reviewing && footer}

      <div role="status">{toast && <div className="toast">{toast.text}</div>}</div>
      {guide && <Guide onClose={closeGuide} />}
      {ask && (
        <ConfirmDialog
          message={ask.message}
          yes={ask.yes}
          onAnswer={(ok) => {
            ask.resolve(ok);
            setAsk(null);
          }}
        />
      )}
    </div>
  );
}

/** Asks before work is replaced. A modal <dialog>: focus stays inside, the safe choice is focused first, Esc keeps the work. */
function ConfirmDialog({ message, yes, onAnswer }: { message: string; yes: string; onAnswer: (ok: boolean) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog
      ref={ref}
      className="confirm"
      aria-labelledby="confirm-msg"
      onCancel={(e) => {
        e.preventDefault();
        onAnswer(false);
      }}
    >
      <p id="confirm-msg">{message}</p>
      <div className="btns">
        <button type="button" onClick={() => onAnswer(false)}>
          Keep my work
        </button>
        <button type="button" className="primary" onClick={() => onAnswer(true)}>
          {yes}
        </button>
      </div>
    </dialog>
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
          <Tag label={conflict ? "conflict" : p.label} focusable={false} />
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
          {replacedBy.message
            ? <>Replaced by message {replacedBy.message}: “{replacedBy.quote?.text}”</>
            : <>Replaced in the client&apos;s reply: “{replacedBy.replyQuote?.text}”</>}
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
