import { expect, test } from "@playwright/test";

const SECTIONS = ["Requests", "Brief Audit", "Threads", "Resolve", "Real-world set"];

test("the top bar's Evaluation link opens the evaluation page", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("navigation").getByRole("link", { name: "Evaluation" }).click();
  await expect(page).toHaveURL(/\/evaluation$/);
  await expect(page.getByRole("heading", { name: "How we check it" })).toBeVisible();
});

test("every section renders with its gates, metrics and gaps; no horizontal scroll", async ({ page }) => {
  await page.goto("/evaluation");
  for (const name of SECTIONS) await expect(page.getByRole("region", { name })).toBeVisible();

  for (const name of SECTIONS.slice(0, 4)) {
    const s = page.getByRole("region", { name });
    await expect(s.getByText("Safety gates · must be 0")).toBeVisible();
    await expect(s.locator(".gate").first()).toBeVisible();
    // The committed results pass every gate, except one Resolve held-out case (a per-unit price kept beside the budget).
    await expect(s.locator(".gate-fail")).toHaveCount(name === "Resolve" ? 1 : 0);
    await expect(s.locator(".eval-table tbody tr").first()).toBeVisible();
    await expect(s.locator(".gaps details").first()).toBeVisible();
  }
  // Resolve shows its held-out runs, and the failed gate names them.
  const resolve = page.getByRole("region", { name: "Resolve" });
  await expect(resolve).toContainText("frozen since 98dae2a");
  await expect(resolve.locator(".gate-fail")).toContainText("Non-facts confirmed");
  await expect(resolve.locator(".gate-fail")).toContainText("Held-out · rules: 1");
  // Placeholder until eval/realworld.json has results.
  await expect(page.getByRole("region", { name: "Real-world set" })).toContainText("Not collected in Round 3");

  // Open every list of misses: long quotes must wrap, not widen the page.
  await page.locator("details").evaluateAll((els) => els.forEach((e) => ((e as HTMLDetailsElement).open = true)));
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
