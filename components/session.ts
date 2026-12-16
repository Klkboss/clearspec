import { useEffect, useRef } from "react";

export const SESSION_PREFIX = "clearspec:";

/**
 * Keeps `snapshot` in this tab's sessionStorage so a refresh doesn't lose work, and hands it to `restore` on mount.
 * Written when the page is hidden or unloads (and when the component unmounts), not on every keystroke.
 * The tab forgets it when it closes; nothing leaves the browser.
 */
export function useSessionSnapshot<T>(key: string, snapshot: T, restore: (saved: T) => void) {
  const latest = useRef(snapshot);
  latest.current = snapshot;
  useEffect(() => {
    const k = SESSION_PREFIX + key;
    try {
      const saved = sessionStorage.getItem(k);
      if (saved) restore(JSON.parse(saved));
    } catch {
      // Storage blocked (some private modes) or unreadable: start fresh.
    }
    const save = () => {
      try {
        sessionStorage.setItem(k, JSON.stringify(latest.current));
      } catch {
        // Full or blocked: the page still works, it just won't survive a refresh.
      }
    };
    const onVisibility = () => document.visibilityState === "hidden" && save();
    addEventListener("pagehide", save);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      save();
      removeEventListener("pagehide", save);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [key]); // runs once: `restore` only calls state setters
}
