"use client";

import { useEffect, useRef, useState } from "react";

/** localStorage key: set once the first-run guide is closed, so it shows on the first visit only. */
export const GUIDE_SEEN = "clearspec:guide-seen";

/** One sentence per label chip, shown on hover, focus or tap. */
export const TIP = {
  confirmed: "The client said this; the quote is checked word for word against their message.",
  unclear: "The client mentioned this, but too vaguely to build or price it.",
  missing: "The client never mentioned this, so it becomes a question.",
  conflict: "Two of the client's wishes clash, so ask which one wins.",
  superseded: "A later message replaced this, so the newer point counts.",
  supported: "This brief line rests on words the client actually wrote.",
  assumed: "This brief line adds something the client never said; confirm it with them.",
  contradicted: "This brief line goes against what the client wrote.",
} as const;

/** Props that give a label chip its tooltip. Not focusable inside another button (buttons must not nest); hover still shows it. */
export const tip = (label: keyof typeof TIP, focusable = true) => ({
  "data-tip": TIP[label],
  "aria-description": TIP[label],
  tabIndex: focusable ? 0 : undefined,
});

const STEPS = [
  ["Paste the request", "Paste what the client sent: an email, a WhatsApp message or a whole thread. Or try a sample. Then press “Mark up request”."],
  [
    "Review the marks",
    "Green marks are Confirmed (the client said it), amber are Unclear (said, but vague) and ‸ is Missing (never mentioned). Click a mark to see its note, and relabel or edit it if you know better.",
  ],
  [
    "Spec & questions",
    "The right panel holds the spec, written from confirmed points only, a checklist and the questions to ask. Send the questions on WhatsApp or by email, or download the spec as a PDF.",
  ],
  ["Client replied?", "Paste their answer under “The client replied?”. Points it clearly confirms move to Confirmed, and the spec and questions update."],
];

/** The first-run walkthrough: a modal <dialog>, so focus stays inside and Esc closes it. */
export function Guide({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [i, setI] = useState(0);
  useEffect(() => {
    ref.current?.showModal();
    ref.current?.querySelector<HTMLElement>(".primary")?.focus();
  }, []);
  const last = i === STEPS.length - 1;
  return (
    <dialog
      ref={ref}
      className="confirm guide"
      aria-labelledby="guide-h"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div aria-live="polite">
        <p className="eyebrow">
          Step {i + 1} of {STEPS.length}
        </p>
        <h2 id="guide-h">{STEPS[i][0]}</h2>
        <p>{STEPS[i][1]}</p>
      </div>
      <div className="btns">
        <button type="button" className="link" onClick={onClose}>
          Skip guide
        </button>
        {i > 0 && (
          <button type="button" onClick={() => setI(i - 1)}>
            Back
          </button>
        )}
        <button type="button" className="primary" onClick={() => (last ? onClose() : setI(i + 1))}>
          {last ? "Done" : "Next"}
        </button>
      </div>
    </dialog>
  );
}
