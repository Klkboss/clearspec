import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const fixture = (name: string) => `e2e/fixtures/${name}`;
const analyse = (page: Page) => page.getByRole("button", { name: "Mark up request →" }).click();
const upload = (page: Page, name: string) => page.locator('input[type="file"]').setInputFiles(fixture(name));
const point = (page: Page, text: string) => page.locator(".point", { hasText: text });

test("pasted WhatsApp thread: timeline, provenance, superseded and agreed points, names masked", async ({ page }) => {
  await page.goto("/");
  await page.locator("#req").fill(readFileSync(fixture("whatsapp-thread.txt"), "utf8"));
  await expect(page.locator(".detected")).toContainText("WhatsApp thread · 5 messages");
  await expect(page.locator(".detected select")).toHaveValue("Neha Kapoor"); // first sender who is not "You"
  await analyse(page);

  await expect(page.locator(".doc-meta")).toContainText("WhatsApp thread · 5 messages · client: Client");
  await expect(page.locator(".timeline > li")).toHaveCount(5);
  await expect(page.locator(".original")).not.toContainText("Neha"); // names are masked before analysis
  await expect(page.locator(".timeline > li").nth(2)).toContainText("Not the client");

  // Every point says where it came from.
  await expect(point(page, "website").first().locator(".point-prov")).toHaveText("From message 1, Client, 10:01 am");

  // "Actually make it 5 pages, not 3": the old count is struck through and linked to the new one; the spec uses 5.
  const old = page.locator(".point-superseded", { hasText: "3 pages" });
  await expect(old).toContainText("Replaced by message 5");
  await expect(page.locator(".original mark.hl-superseded", { hasText: "3 pages" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Deliverables", exact: true })).toHaveValue(/5 pages/);
  await expect(page.getByRole("textbox", { name: "Deliverables", exact: true })).not.toHaveValue(/3 pages/);
  await old.getByRole("button", { name: /Replaced by message 5/ }).click();
  await expect(page.locator(".point-active")).toContainText("5 pages");

  // The provider's price was acknowledged with "ok": Unclear, never Confirmed, with both messages named.
  const price = page.locator(".point-unclear", { hasText: "₹20,000" });
  await expect(price).toContainText("agreed in message 4");
  await expect(price).toContainText("Agreed in chat, so confirm it in writing.");
  await expect(page.getByRole("textbox", { name: "Budget", exact: true })).toHaveValue("");
});

test("uploaded TXT export is read in the browser and analysed as a thread", async ({ page }) => {
  await page.goto("/");
  await upload(page, "whatsapp-thread.txt");
  await expect(page.locator("#req")).toHaveValue(/Neha Kapoor: Hi! I need a website/);
  await expect(page.locator(".detected")).toContainText("WhatsApp thread · 5 messages · from whatsapp-thread.txt");
  await analyse(page);
  await expect(page.locator(".timeline > li")).toHaveCount(5);
  await expect(page.locator(".point-superseded")).toHaveCount(1);
});

test("uploaded DOCX email thread: messages in time order, the newer budget wins", async ({ page }) => {
  await page.goto("/");
  await upload(page, "email-thread.docx");
  await expect(page.locator(".detected")).toContainText("Email thread · 3 messages");
  await analyse(page);
  await expect(page.locator(".msg-head").first()).toContainText("Monday, 14 December 2026 11:20 AM");
  await expect(page.locator(".point-superseded", { hasText: "₹60,000" })).toContainText("Replaced by message 3");
  await expect(page.getByRole("textbox", { name: "Budget", exact: true })).toHaveValue(/80,000/);
  await expect(page.locator(".original")).not.toContainText("@"); // emails masked
});

test("uploaded PDF longer than one request is split into parts; parts that disagree become a conflict", async ({ page }) => {
  await page.goto("/");
  await upload(page, "long-brief.pdf");
  await expect(page.locator(".detected")).toContainText("Document · 2 parts · from long-brief.pdf");
  await analyse(page);
  await expect(page.locator(".msg-head").first()).toContainText("Part 1 · long-brief.pdf");
  const conflict = (q: string) => page.locator(".point-conflict").filter({ has: page.locator(".point-quote", { hasText: q }) });
  await expect(conflict("Rs 40,000")).toContainText("Part 2 says “Rs 55,000”");
  await expect(conflict("Rs 55,000")).toContainText("Part 1 says “Rs 40,000”");
  await expect(page.locator(".point-superseded")).toHaveCount(0);
});

test("a blank-line thread is only split when the toggle is on", async ({ page }) => {
  await page.goto("/");
  await page.locator("#req").fill("Need a portfolio website.\n\nBudget Rs 20,000.\n\nActually make the budget Rs 25,000.");
  await expect(page.locator(".detected")).toHaveCount(0);
  await page.getByRole("switch", { name: /This is a thread/ }).check();
  await expect(page.locator(".detected")).toContainText("Thread · 3 messages");
  await analyse(page);
  await expect(page.locator(".point-superseded", { hasText: "Rs 20,000" })).toBeVisible();
});

test("a file over 2 MB is refused with an explanation", async ({ page }) => {
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({ name: "big.txt", mimeType: "text/plain", buffer: Buffer.alloc(2 * 1024 * 1024 + 1, "a") });
  await expect(page.locator("p.error")).toContainText("the limit is 2 MB");
});

test("the API validates thread options and limits", async ({ request }) => {
  const bad = await request.post("/api/analyze", { data: { text: "Need a website", thread: { plain: "yes" } } });
  expect(bad.status()).toBe(400);
  const many = Array.from({ length: 41 }, (_, i) => `12/15/26, 10:${String(i).padStart(2, "0")} AM - Priya: message ${i}`).join("\n");
  expect((await request.post("/api/analyze", { data: { text: many } })).status()).toBe(413);
  const ok = await request.post("/api/analyze", { data: { text: readFileSync(fixture("whatsapp-thread.txt"), "utf8"), thread: { client: "Neha Kapoor" } } });
  expect(ok.status()).toBe(200);
  const r = await ok.json();
  expect(r.thread.messages).toHaveLength(5);
  expect(r.thread.client).toBe("Neha Kapoor");
});
