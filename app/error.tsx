"use client";

import { SESSION_PREFIX } from "@/components/session";

// Last line of defence: never a blank page. Saved work may be what broke the page, so starting over clears it.
export default function Error() {
  function startOver() {
    try {
      for (const k of Object.keys(sessionStorage)) if (k.startsWith(SESSION_PREFIX)) sessionStorage.removeItem(k);
    } catch {
      // storage blocked: nothing was saved
    }
    location.assign("/");
  }
  return (
    <main className="start" role="alert">
      <h2>Something went wrong on this page.</h2>
      <p className="lede">Start over to get back to a working page, then paste the request again.</p>
      <button type="button" className="primary" onClick={startOver}>
        Start over
      </button>
    </main>
  );
}
