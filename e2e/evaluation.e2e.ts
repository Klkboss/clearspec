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
    await expect(s.locator(".gate-fail")).toHaveCount(0); // the committed results pass every gate
    await expect(s.locator(".eval-table tbody tr").first()).toBeVisible();
    await expect(s.locator(".gaps details").first()).toBeVisible();
  }
  // Resolve has no held-out set yet, and says so.
  await expect(page.getByRole("region", { name: "Resolve" })).toContainText("No held-out set yet");
  // Placeholder until eval/realworld.json has results.
  await expect(page.getByRole("region", { name: "Real-world set" })).toContainText("Not measured yet");

  // Open every list of misses: long quotes must wrap, not widen the page.
  await page.locator("details").evaluateAll((els) => els.forEach((e) => ((e as HTMLDetailsElement).open = true)));
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
