// Optional client-side masking before the request leaves the browser.

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
// Phone numbers: +91 98765 43210, 98765-43210, 9876543210, and partly hidden ones like 98xxxxxx12.
const PHONE = /(?:\+?\d{1,3}[\s-]?)?(?:\d[\s-]?){5,}[\dx]{0,8}\d|\b\d{2}x{4,}\d{2}\b/gi;

export function maskPII(text: string): { text: string; count: number } {
  let count = 0;
  const masked = text
    .replace(EMAIL, () => {
      count++;
      return "[email]";
    })
    .replace(PHONE, (m) => {
      // Leave short numbers (prices, counts, years) alone.
      const digits = m.replace(/[^\dx]/gi, "");
      if (digits.length < 10) return m;
      count++;
      return "[phone]";
    });
  return { text: masked, count };
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Thread masking: sender names become roles everywhere in the thread (headers and text). The client becomes
 * "Client", other senders "Person 2", "Person 3"…; "You" stays. A first name on its own ("Hi Priya") is replaced
 * too when no other sender shares it. Returns the client's new name so the server can still find their messages.
 */
export function maskNames(text: string, senders: string[], client: string | null): { text: string; count: number; client: string | null } {
  const alias = new Map<string, string>();
  let k = 1;
  for (const s of senders) if (!alias.has(s)) alias.set(s, /^you$/i.test(s) ? s : s === client ? "Client" : `Person ${++k}`);
  const firsts = [...alias.keys()].map((s) => s.split(/\s+/)[0]);
  const pairs: [string, string][] = [];
  for (const [s, a] of alias) {
    if (s === a) continue;
    pairs.push([s, a]);
    const first = s.split(/\s+/)[0];
    if (first !== s && /^\p{L}{3,}$/u.test(first) && firsts.filter((f) => f === first).length === 1) pairs.push([first, a]);
  }
  pairs.sort((a, b) => b[0].length - a[0].length); // "Priya Sharma" before "Priya"
  let count = 0;
  for (const [s, a] of pairs)
    text = text.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(s)}(?![\\p{L}\\p{N}])`, "gu"), () => {
      count++;
      return a;
    });
  return { text, count, client: client === null ? null : (alias.get(client) ?? client) };
}
