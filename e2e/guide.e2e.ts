import { expect, test, type Page } from "@playwright/test";

const bakery = async (page: Page) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Bakery (mixed)" }).click(); // one click analyses
  await expect(page.locator(".status")).toContainText("Rules-only mode");
};
const tipShown = (page: Page, selector: string) => page.locator(selector).first().evaluate((e) => getComputedStyle(e, "::after").content);

test.describe("first visit", () => {
  // A new visitor: nothing in localStorage (the config marks the guide as seen for every other test).
  test.use({ storageState: { cookies: [], origins: [] } });

  test("the guide opens once, steps by keyboard, can be skipped, and Show guide reopens it", async ({ page }) => {
    await page.goto("/");
    const guide = page.getByRole("dialog");
    await expect(guide).toContainText("Step 1 of 4");
    await expect(guide).toContainText("Paste the request");
    await expect(page.getByRole("button", { name: "Next" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(guide).toContainText("Step 2 of 4");
    await expect(guide).toContainText("Review the marks");

    await page.getByRole("button", { name: "Skip guide" }).click();
    await expect(guide).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem("clearspec:guide-seen"))).toBe("1");

    // Not shown again on the next visit.
    await page.reload();
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // Reopened from the top bar: Back, Next to the end, Done closes.
    await page.getByRole("button", { name: "Show guide" }).click();
    await expect(guide).toContainText("Step 1 of 4");
    for (const step of ["Review the marks", "Spec & questions", "Client replied?"]) {
      await page.getByRole("button", { name: "Next" }).click();
      await expect(guide).toContainText(step);
    }
    await page.getByRole("button", { name: "Back" }).click();
    await expect(guide).toContainText("Step 3 of 4");
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByRole("button", { name: "Done" }).click();
    await expect(guide).toHaveCount(0);

    // Esc closes it.
    await page.getByRole("button", { name: "Show guide" }).click();
    await expect(guide).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(guide).toHaveCount(0);
  });
});

test("Show guide is also in the review's top bar", async ({ page }) => {
  await bakery(page);
  await page.getByRole("button", { name: "Show guide" }).click();
  await expect(page.getByRole("dialog")).toContainText("Step 1 of 4");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("each mode tab says what it does", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("tab", { name: "Mark up a request" })).toContainText("Find what the client said, left vague or never mentioned.");
  await expect(page.getByRole("tab", { name: "Audit a brief" })).toContainText("Check a written brief line by line");
});

test("every label chip explains itself in one sentence on hover, focus or tap", async ({ page }) => {
  await page.goto("/");
  // The key on the start page: hover shows the tooltip, a click or tap (focus) shows it too.
  const confirmed = page.locator(".key .tag-confirmed");
  expect(await tipShown(page, ".key .tag-confirmed")).toBe("none");
  await confirmed.hover();
  expect(await tipShown(page, ".key .tag-confirmed")).toContain("The client said this");
  await page.locator(".key .tag-missing").click();
  await expect(page.locator(".key .tag-missing")).toBeFocused();
  expect(await tipShown(page, ".key .tag-missing")).toContain("never mentioned");

  await page.getByRole("button", { name: "Bakery (mixed)" }).click();
  await expect(page.locator(".counts .tag-unclear")).toHaveAttribute("aria-description", /too vaguely to build or price/);
  const tips: Record<string, RegExp> = {
    Confirmed: /word for word/,
    Unclear: /too vaguely/,
    Missing: /never mentioned/,
    Conflict: /clash/,
  };
  for (const [text, tip] of Object.entries(tips)) {
    await expect(page.locator(".point .tag", { hasText: new RegExp(`^${text}$`) }).first()).toHaveAttribute("data-tip", tip);
  }

  // Audit labels.
  await page.getByRole("button", { name: "New request" }).click();
  await page.getByRole("tab", { name: "Audit a brief" }).click();
  await page.getByRole("button", { name: "ChatGPT bakery brief" }).click();
  await expect(page.locator(".counts .tag-confirmed")).toHaveAttribute("data-tip", /rests on words the client actually wrote/);
  await expect(page.locator(".counts .tag-unclear")).toHaveAttribute("data-tip", /never said/);
  await expect(page.locator(".counts .tag-missing")).toHaveAttribute("data-tip", /goes against what the client wrote/);
});

test("questions go out on WhatsApp or by email with the ranked questions as the text", async ({ page }) => {
  await bakery(page);
  await page.getByRole("tab", { name: /Questions/ }).click();
  const message = await page.locator("#msg").inputValue();
  expect(message).toMatch(/^Hi! Thanks[\s\S]*\n1\. /);

  const wa = new URL((await page.getByRole("link", { name: "Send on WhatsApp" }).getAttribute("href"))!);
  expect(wa.origin + wa.pathname).toBe("https://wa.me/"); // no number: the user picks the chat
  expect(wa.searchParams.get("text")).toBe(message);
  await expect(page.getByRole("link", { name: "Send on WhatsApp" })).toHaveAttribute("target", "_blank");

  const mail = (await page.getByRole("link", { name: "Send by email" }).getAttribute("href"))!;
  expect(mail.startsWith("mailto:?")).toBe(true);
  const params = new URLSearchParams(mail.slice("mailto:?".length));
  expect(params.get("subject")).toBe("Questions about your project: Website");
  expect(params.get("body")).toBe(message);

  // An edited message is what gets sent.
  await page.locator("#msg").fill("Hi! One question: what is the deadline?");
  await expect(page.getByRole("link", { name: "Send on WhatsApp" })).toHaveAttribute("href", "https://wa.me/?text=Hi!%20One%20question%3A%20what%20is%20the%20deadline%3F");
});

test("Download PDF prints a clean spec: spec, checklist, questions and change log, no app chrome", async ({ page }) => {
  await bakery(page);
  await page.getByRole("textbox", { name: "Client reply" }).fill("The deadline is 1 November 2027.");
  await page.getByRole("button", { name: "Apply reply" }).click();
  await expect(page.locator(".toast")).toContainText("updated from the reply");

  await page.evaluate(() => {
    (window as unknown as { printed: number }).printed = 0;
    window.print = () => void (window as unknown as { printed: number }).printed++;
  });
  await page.getByRole("button", { name: "Download PDF" }).click();
  expect(await page.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(1);
  await expect(page.locator(".print-only")).toBeHidden(); // screen: not shown

  await page.emulateMedia({ media: "print" });
  const doc = page.locator(".print-only");
  await expect(doc).toBeVisible();
  for (const chrome of [".topbar", ".status", ".workspace", ".tabbar", ".foot"]) await expect(page.locator(chrome).first()).toBeHidden();
  await expect(doc.locator("h2")).toHaveText("Project spec · draft");
  await expect(doc.locator("tr", { hasText: "Project type" })).toContainText("Website [From request]");
  await expect(doc.locator("tr", { hasText: "Deadline" })).toContainText("[From client reply]");
  await expect(doc.locator("h3")).toHaveText(["Deliverables checklist", "Questions for the client", "Changes from the client's reply"]);
  await expect(doc.locator("ol li").first()).toContainText(/\[P1 · Conflict · /); // labels as plain text, not chips
  await expect(doc).toContainText("1 November 2027");
  await expect(doc.locator("mark, .tag, button")).toHaveCount(0);
});
