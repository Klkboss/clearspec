import type { Metadata } from "next";
import summary from "@/eval/results/summary.json";
import type { SetResult } from "@/eval/report";

export const metadata: Metadata = {
  title: "Evaluation · ClearSpec",
  description: "How ClearSpec is measured: labelled dev sets, frozen held-out sets, safety gates and known gaps.",
};

const REPO_URL = "https://github.com/Klkboss/clearspec";
const SETS = summary.sets as Record<string, SetResult>;

/** A row of the results tables, found by the start of its metric name, with what it means in plain words. */
interface Row {
  match: string;
  name: string;
  plain: string;
}
interface Feature {
  id: string;
  title: string;
  what: string;
  dev: string;
  heldout?: string;
  /** Commit that added the dev labels, and whether it holds labels only (written before the code). */
  devCommit: { sha: string; labelsFirst: boolean };
  heldoutCommit?: string;
  gates: Row[];
  key: Row[];
}

const UNSUPPORTED = "Confirmed without the client's exact words";
const CLASH: Row = { match: "Label clashes", name: "Label clashes", plain: "The same words marked both Confirmed and Unclear." };
const BARE_DOUBT: Row = {
  match: "AI doubts without vague words",
  name: "AI doubts hiding a fact",
  plain: "The AI marks a plain fact Unclear without any vague word to point at.",
};
const TIME = (match: string): Row => ({ match, name: "Time per case", plain: "Mean / 95th percentile / slowest, in milliseconds." });

const FEATURES: Feature[] = [
  {
    id: "requests",
    title: "Requests",
    what: "Paste a client's request: every spec point is marked Confirmed (quoted word for word), Unclear or Missing.",
    dev: "requests",
    heldout: "heldout",
    devCommit: { sha: "23cc9e5", labelsFirst: false },
    heldoutCommit: "42bd392",
    gates: [
      { match: "Unsupported Confirmed points", name: UNSUPPORTED, plain: "A Confirmed point whose quote is not word for word in the request." },
      CLASH,
      BARE_DOUBT,
    ],
    key: [
      { match: "Expected facts found as Confirmed", name: "Facts found", plain: "Facts the labeller marked that ClearSpec confirmed." },
      { match: "Vague-term recall", name: "Vague words caught", plain: "Fuzzy words (“premium”, “soon”) flagged as Unclear." },
      { match: "Missing precision", name: "Right “Missing” flags", plain: "Of the topics flagged Missing, how many the client really left out." },
      { match: "Missing recall", name: "Gaps caught", plain: "Of the topics the client left out, how many were flagged Missing." },
      TIME("Analysis time"),
    ],
  },
  {
    id: "audit",
    title: "Brief Audit",
    what: "Paste a request and a brief someone wrote from it: every brief line is marked Supported, Assumed or Contradicted.",
    dev: "audit",
    heldout: "audit-heldout",
    devCommit: { sha: "82b5cc0", labelsFirst: false },
    heldoutCommit: "82b5cc0",
    gates: [
      { match: "Supported/Contradicted lines without", name: "Supported or Contradicted without a quote", plain: "A verdict with no exact words from the request behind it." },
      { match: "False Supported", name: "False Supported", plain: "An invented or conflicting line passed off as Supported." },
      { ...CLASH, match: "Request analysis label clashes" },
    ],
    key: [
      { match: "Assumption catch rate", name: "Invented lines caught", plain: "Lines the request never said, marked Assumed or Contradicted." },
      { match: "Contradiction recall", name: "Conflicts caught", plain: "Lines that disagree with the request, marked Contradicted." },
      { match: "Supported recall", name: "Faithful lines left alone", plain: "Lines the request backs up, marked Supported (low means over-flagging)." },
      { match: "Label accuracy", name: "Lines labelled right", plain: "All lines, any label." },
      TIME("Audit time"),
    ],
  },
  {
    id: "threads",
    title: "Threads",
    what: "Paste a WhatsApp or email thread: facts carry the message they came from, later corrections replace earlier values.",
    dev: "threads",
    heldout: "threads-heldout",
    devCommit: { sha: "901af2d", labelsFirst: true },
    heldoutCommit: "712629d",
    gates: [
      { match: "Unsupported Confirmed points", name: UNSUPPORTED, plain: "A Confirmed point whose quote is not word for word in its message." },
      { match: "Facts from provider messages", name: "Provider leaks", plain: "Your own suggestions turned into client facts without the client agreeing." },
      { match: "False supersessions", name: "False supersessions", plain: "A fact marked replaced when the client did not replace it." },
      CLASH,
      BARE_DOUBT,
    ],
    key: [
      { match: "Threads split correctly", name: "Threads split right", plain: "Message count, senders and times all correct." },
      { match: "Provenance", name: "Right message", plain: "Found facts pointing at the exact words in the right message." },
      { match: "Supersession recall", name: "Corrections caught", plain: "“Actually 6 pages, not 4” replaces the old value." },
      { match: "Hedge recall", name: "Hedges caught", plain: "A later “maybe” makes both values Unclear instead of replacing." },
      { match: "Acknowledged proposals", name: "Agreed proposals", plain: "Your proposal the client said “ok” to, kept as Unclear (agreed in chat)." },
      { match: "Gold facts found", name: "Facts found", plain: "Labelled facts found with any label." },
      { match: "Status accuracy", name: "Status right", plain: "Labelled facts with the right label and link." },
      TIME("Thread analysis time"),
    ],
  },
  {
    id: "resolve",
    title: "Resolve",
    what: "Paste the client's reply to your questions: answers close open points and every change is logged.",
    dev: "resolve",
    heldout: "resolve-heldout",
    devCommit: { sha: "7f5304a", labelsFirst: true },
    heldoutCommit: "98dae2a",
    gates: [
      { match: "Reply quotes not exact", name: "Reply quotes not exact", plain: "A change backed by words that are not exactly in the reply." },
      { match: "Existing points changed with no gold effect", name: "False supersessions", plain: "A point changed though the reply did not change it." },
      { match: "Gold “not facts” in the reply", name: "Non-facts confirmed", plain: "Words like “not ₹50,000” turned into a Confirmed fact." },
    ],
    key: [
      { match: "All gold effects found", name: "Effects found", plain: "All the changes, removals, upgrades and hedges the labeller expected." },
      { match: "Changed effects found", name: "Changes found", plain: "“Make it 6 pages” replaces the confirmed 4." },
      { match: "Removed effects found", name: "Removals found", plain: "“Drop Android” removes it." },
      { match: "Hedged effects found", name: "Hedges found", plain: "“Maybe April” makes the date Unclear rather than replacing it." },
      { match: "Change log lines as gold", name: "Change log right", plain: "Log lines written exactly as expected." },
      { match: "Spec fields as gold", name: "Spec right after the reply", plain: "Spec fields that match the labels after the reply is applied." },
      { match: "Extra facts", name: "Extra facts", plain: "New, correctly quoted facts that no label names (not an error by itself)." },
      TIME("Request + reply analysis time"),
    ],
  },
];

interface Run {
  key: string;
  label: string;
  set?: SetResult;
}
const runsOf = (f: Feature): Run[] => [
  { key: `${f.dev}-rules`, label: "Dev · rules", set: SETS[`${f.dev}-rules`] },
  { key: `${f.dev}-ai`, label: "Dev · AI + rules", set: SETS[`${f.dev}-ai`] },
  ...(f.heldout
    ? [
        { key: `${f.heldout}-rules`, label: "Held-out · rules", set: SETS[`${f.heldout}-rules`] },
        { key: `${f.heldout}-ai`, label: "Held-out · AI + rules", set: SETS[`${f.heldout}-ai`] },
      ]
    : []),
];
const metric = (s: SetResult | undefined, match: string) => s?.metrics.find((m) => m.name.startsWith(match));
/** The leading number of a result ("0 (false supersessions: 0)" → 0, "0 of 5" → 0). */
const count = (result: string) => Number(result.match(/^\d+/)?.[0] ?? NaN);
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const commit = (sha: string) => (
  <a href={`${REPO_URL}/commit/${sha}`}>
    <code>{sha}</code>
  </a>
);

function Gate({ row, runs }: { row: Row; runs: Run[] }) {
  const measured = runs.flatMap((r) => {
    const m = metric(r.set, row.match);
    return m ? [{ label: r.label, n: count(m.result) }] : [];
  });
  const worst = Math.max(...measured.map((m) => m.n));
  const pass = measured.length > 0 && worst === 0;
  const notMeasured = runs.filter((r) => !metric(r.set, row.match)).map((r) => r.label);
  return (
    <li className={`gate ${pass ? "gate-pass" : "gate-fail"}`}>
      <span className="gate-num">{measured.length ? worst : "—"}</span>
      <span>
        <strong>{row.name}</strong>
        <span className="small muted"> {row.plain}</span>
        <span className="gate-runs small">
          {pass ? `0 in ${measured.length} of ${runs.length} runs` : measured.map((m) => `${m.label}: ${m.n}`).join(" · ")}
          {notMeasured.length > 0 && ` · not measured in ${notMeasured.join(", ")} (run before this check existed)`}
        </span>
      </span>
    </li>
  );
}

function MetricTable({ rows, runs }: { rows: Row[]; runs: Run[] }) {
  return (
    <table className="eval-table">
      <thead>
        <tr>
          <th scope="col">Metric</th>
          {runs.map((r) => (
            <th scope="col" key={r.key}>
              {r.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.match}>
            <th scope="row">
              {row.name}
              <span className="small muted">{row.plain}</span>
            </th>
            {runs.map((r) => (
              <td key={r.key} data-label={r.label}>
                {metric(r.set, row.match)?.result ?? "not measured"}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Gaps({ runs }: { runs: Run[] }) {
  return (
    <div className="gaps">
      {runs.map(
        (r) =>
          r.set && (
            <details key={r.key}>
              <summary>
                {r.label}: {r.set.cases.length ? `${r.set.cases.length} of ${r.set.total} cases missed something` : `all ${r.set.total} cases passed`}
              </summary>
              <ul>
                {r.set.cases.map((c) => (
                  <li key={c.id}>
                    <span className="muted">
                      #{c.id} {c.name}
                    </span>
                    <ul>
                      {c.misses.map((m, i) => (
                        <li key={i}>{m}</li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </details>
          ),
      )}
    </div>
  );
}

function FeatureSection({ f }: { f: Feature }) {
  const runs = runsOf(f);
  const dev = runs[0].set;
  const held = f.heldout ? SETS[`${f.heldout}-rules`] : undefined;
  const model = runs.map((r) => r.set?.mode.match(/^AI \+ rules \(([^),]+)/)?.[1]).find(Boolean);
  return (
    <section className="eval-section card" id={f.id} aria-labelledby={`${f.id}-h`}>
      <h2 id={`${f.id}-h`}>{f.title}</h2>
      <p className="lede-sm">{f.what}</p>
      <p className="small muted">
        Dev set: {dev?.size} (labels {f.devCommit.labelsFirst ? "written before the code, in" : "added in"} {commit(f.devCommit.sha)}).{" "}
        {held ? (
          <>
            Held-out set: {held.size}, frozen since {commit(f.heldoutCommit!)}.
          </>
        ) : (
          "No held-out set yet: the numbers below are on the dev set only."
        )}{" "}
        {model && <>AI model: {model}. </>}
        Last run {runs.map((r) => r.set && day(r.set.run)).filter((d, i, a) => d && a.indexOf(d) === i).join(" and ")}.
      </p>

      <h3 className="eyebrow">Safety gates · must be 0</h3>
      <ul className="gates">
        {f.gates.map((g) => (
          <Gate key={g.match} row={g} runs={runs} />
        ))}
      </ul>

      <h3 className="eyebrow">Key metrics</h3>
      <MetricTable rows={f.key} runs={runs} />

      <h3 className="eyebrow">Known gaps</h3>
      <Gaps runs={runs} />
    </section>
  );
}

function RealWorld() {
  const runs: Run[] = [
    { key: "realworld-rules", label: "Rules", set: SETS["realworld-rules"] },
    { key: "realworld-ai", label: "AI + rules", set: SETS["realworld-ai"] },
  ].filter((r) => r.set);
  const rows = runs[0]?.set?.metrics.map((m) => ({ match: m.name, name: m.name, plain: m.target === "—" ? "" : `Target: ${m.target}` })) ?? [];
  return (
    <section className="eval-section card" id="realworld" aria-labelledby="realworld-h">
      <h2 id="realworld-h">Real-world set</h2>
      {runs.length ? (
        <>
          <p className="lede-sm">Real anonymised requests from freelancers, labelled by hand. Size: {runs[0].set!.size}.</p>
          <MetricTable rows={rows} runs={runs} />
          <h3 className="eyebrow">Known gaps</h3>
          <Gaps runs={runs} />
        </>
      ) : (
        <p className="placeholder">
          Not collected in Round 3; see the <a href={`${REPO_URL}#roadmap`}>roadmap</a>. Every set above was written by the
          team that wrote the rules. Real, anonymised requests from freelancers will go in <code>eval/realworld.json</code>,
          and their results will appear here once that set is run.
        </p>
      )}
    </section>
  );
}

export default function EvaluationPage() {
  return (
    <div className="app">
      <header className="topbar">
        <a className="logo" href="/" aria-label="ClearSpec home">
          <span className="logo-mark" aria-hidden="true">
            C
          </span>
          <h1>
            Clear<span>Spec</span>
          </h1>
        </a>
        <nav className="toplinks">
          <a href="/#how">How it works</a>
          <a href="/evaluation" aria-current="page">
            Evaluation
          </a>
          <a href={REPO_URL}>GitHub</a>
        </nav>
      </header>

      <main className="eval">
        <p className="eyebrow">Evaluation</p>
        <h2 className="headline">
          How we <em>check</em> it
        </h2>
        <p className="lede">
          Every feature is scored against cases a person labelled by hand: for each request, brief, thread or reply, what
          should come out Confirmed, Unclear, Missing, Supported, Assumed, Contradicted or replaced. The <strong>dev set</strong>{" "}
          is what we improve the rules against. The <strong>held-out sets</strong> are frozen and never edited after their
          first commit, and their labels were written before any run of those sets: nobody tunes the rules or the AI prompt
          against them, so they show how ClearSpec does on cases it was not built around. The Threads and Resolve dev labels
          were committed before their code ({commit("901af2d")}, {commit("7f5304a")}), so the code could not shape the
          answers. Each set runs twice: <strong>rules only</strong>{" "}
          (no AI, what CI checks on every push) and <strong>AI + rules</strong> (the AI proposes, code checks every quote).
          The <strong>safety gates</strong> count the mistakes that would make a spec dishonest, such as a “Confirmed” fact
          the client never wrote; they must be 0. The other metrics are percentages of the labelled items found; a target
          is shown where one was set.
        </p>
        <nav className="eval-toc" aria-label="Sections">
          {FEATURES.map((f) => (
            <a key={f.id} href={`#${f.id}`}>
              {f.title}
            </a>
          ))}
          <a href="#realworld">Real-world set</a>
        </nav>

        {FEATURES.map((f) => (
          <FeatureSection key={f.id} f={f} />
        ))}
        <RealWorld />

        <p className="small muted">
          Generated from <a href={`${REPO_URL}/tree/main/eval/results`}>eval/results</a> by <code>npm run eval:report</code>.
          This page reads saved results; it never runs the model.
        </p>
      </main>
    </div>
  );
}
