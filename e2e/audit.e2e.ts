import { expect, test, type Page } from "@playwright/test";

const status = (page: Page) => page.locator(".status");
const line = (page: Page, text: RegExp) => page.locator(".audit-brief mark", { hasText: text });

async function auditSample(page: Page) {
  await page.goto("/");
  await page.getByRole("tab", { name: "Audit a brief" }).click();
  await page.getByRole("button", { name: "ChatGPT bakery brief" }).click(); // one click audits
}

test("audit: a ChatGPT bakery brief's invented pages and timeline are flagged, and the assumptions copy", async ({ page }) => {
  await auditSample(page);
  await expect(status(page)).toContainText("Rules-only mode");
  await expect(page.locator(".counts")).toHaveText(/^\d+ supported \d+ assumed \d+ contradicted$/);

  // Invented pages and timeline: Assumed or Contradicted, never Supported.
  await expect(line(page, /^5 pages: Home, About, Menu, Gallery, Contact/)).toHaveClass(/hl-(unclear|conflict)/);
  await expect(line(page, /^Delivery in 2 weeks/)).toHaveClass(/hl-(unclear|conflict)/);
  await expect(page.locator(".point", { hasText: "Delivery in 2 weeks" })).toContainText("before Diwali");

  // A supported line shows its verified source in the request.
  await expect(line(page, /^Online ordering/)).toHaveClass(/hl-confirmed/);
  await line(page, /^Online ordering/).click();
  await expect(page.locator(".audit-request mark")).toHaveText("online ordering");

  await page.getByRole("button", { name: "Copy assumptions" }).click();
  await expect(page.locator(".toast")).toHaveText("Assumptions copied");
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toMatch(/^Assumptions to confirm with the client:/);
  expect(text).toContain("5 pages: Home, About, Menu, Gallery, Contact");
  expect(text).toContain("Delivery in 2 weeks");
  expect(text).not.toContain("- Online ordering");

  await page.getByRole("button", { name: "New audit" }).click();
  await expect(page.getByRole("tab", { name: "Audit a brief" })).toBeVisible();
});

test("audit: server down still gives the audit, run in the browser", async ({ page }) => {
  await page.route("/api/analyze", (route) => route.abort("failed"));
  await auditSample(page);
  await expect(status(page)).toContainText("couldn't be reached");
  await expect(line(page, /^Delivery in 2 weeks/)).toHaveClass(/hl-unclear/);
});

test("audit: missing and oversized input is rejected with a plain message", async ({ page, request }) => {
  await page.goto("/");
  await page.getByRole("tab", { name: "Audit a brief" }).click();
  await page.getByRole("textbox", { name: "The client's request" }).fill("Need a website");
  await page.getByRole("button", { name: "Check brief →" }).click();
  await expect(page.locator(".error")).toHaveText("Paste the brief you want to check.");

  const tooLong = Array.from({ length: 61 }, (_, i) => `- Line ${i + 1}`).join("\n");
  const res = await request.post("/api/analyze", { data: { text: "Need a website", brief: tooLong } });
  expect(res.status()).toBe(413);
});
