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
