// The server gives the AI its deadline; this only catches a server or network that hangs.
export const SERVER_TIMEOUT_MS = 20_000;

/**
 * Posts to /api/analyze. Reliability fallback: if the server can't answer, `local` runs the same
 * pipeline in the browser without the AI step. Returns null when the input was rejected (shown via onInputError).
 */
export async function postOrLocal<T extends { fallbackReason?: string }>(
  body: object,
  local: () => Promise<T>,
  onInputError: (message: string) => void,
): Promise<T | null> {
  const inBrowser = async (why: string) => {
    const r = await local();
    r.fallbackReason = `${why} Showing the rules-only result, run in your browser (still fully verified).`;
    return r;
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
      onInputError(j.error ?? "Request rejected.");
      return null;
    }
    if (r.status === 429) return await inBrowser("You've sent a lot of requests this minute, so the AI step is paused for you.");
    if (!r.ok) throw new Error(`the server returned an error (HTTP ${r.status})`);
    return (await r.json()) as T;
  } catch (e) {
    const name = (e as Error).name;
    return await inBrowser(
      name === "TimeoutError" ? `The server took longer than ${SERVER_TIMEOUT_MS / 1000} s.` : `The server couldn't answer (${(e as Error).message}).`,
    );
  }
}
