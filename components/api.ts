// The server gives the AI its deadline; this only catches a server or network that hangs.
export const SERVER_TIMEOUT_MS = 20_000;

export const IN_BROWSER = "Showing the rules-only result, run in your browser (still fully verified).";

/** Browser masking ("Priya" → "Client", "a@b.co" → "[email]") can push text that fit just over a limit. */
export const maskedOver = (what: string, thing: string, length: number, limit: number) =>
  `Masking ${what} made the ${thing} ${length.toLocaleString()} characters, over the ${limit.toLocaleString()} limit. Shorten it a little.`;

/** Emoji-only, punctuation-only or one-letter input has nothing to review. */
export const tooShort = (s: string) => (s.match(/[\p{L}\p{N}]/gu)?.length ?? 0) < 3;

/**
 * Posts to /api/analyze. Reliability fallback: if the server can't answer, `local` runs the same
 * pipeline in the browser without the AI step. Returns null when the input was rejected or nothing
 * could run (shown via onInputError), so callers always end their loading state.
 */
export async function postOrLocal<T extends { fallbackReason?: string }>(
  body: object,
  local: () => Promise<T>,
  onInputError: (message: string) => void,
): Promise<T | null> {
  const inBrowser = async (why: string) => {
    try {
      const r = await local();
      r.fallbackReason = `${why} ${IN_BROWSER}`;
      return r;
    } catch {
      onInputError("Something went wrong while checking this text. Please try again.");
      return null;
    }
  };
  try {
    const r = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(SERVER_TIMEOUT_MS),
    });
    if (r.status === 400 || r.status === 413) {
      const j = await r.json().catch(() => ({}));
      onInputError(j.error ?? "That text can't be checked. Shorten it and try again.");
      return null;
    }
    if (r.status === 429) return await inBrowser("You've sent a lot of requests this minute, so the AI step is paused for you.");
    if (!r.ok) return await inBrowser(`The server had a problem (error ${r.status}).`);
    const j = await r.json();
    // A proxy or captive portal can answer 200 with something else; rendering it would break the page.
    if (!Array.isArray(j?.points ?? j?.items)) return await inBrowser("The server sent an unexpected answer.");
    return j as T;
  } catch (e) {
    const why =
      (e as Error).name === "TimeoutError"
        ? `The server took longer than ${SERVER_TIMEOUT_MS / 1000} s.`
        : e instanceof SyntaxError
          ? "The server sent an unexpected answer."
          : !navigator.onLine
          ? "You're offline."
          : "The server couldn't be reached.";
    return await inBrowser(why);
  }
}
