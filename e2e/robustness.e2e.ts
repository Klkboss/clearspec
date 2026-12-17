// Robustness: bad input, empty states, refresh, Back, the same action twice, bad files and a failing network.
// Every case runs on desktop and mobile (playwright.config.ts projects).
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const fixture = (name: string) => `e2e/fixtures/${name}`;
const req = (page: Page) => page.locator("#req");
const analyseBtn = (page: Page) => page.getByRole("button", { name: /^(Mark up request →|Marking up…)$/ });
const analyse = (page: Page) => page.getByRole("button", { name: "Mark up request →" }).click();
const status = (page: Page) => page.locator(".status");
const error = (page: Page) => page.locator("p.error");
const upload = (page: Page, file: string | { name: string; mimeType: string; buffer: Buffer }) =>
  page.locator('input[type="file"]').setInputFiles(file);
const slowServer = (page: Page, ms: number) =>
  page.route("/api/analyze", async (route) => {
    await new Promise((r) => setTimeout(r, ms));
    await route.continue().catch(() => {}); // the page may have moved on
  });
const thread = (messages: number, sender = "Priya") =>
  Array.from({ length: messages }, (_, i) => `12/15/26, 10:${String(i).padStart(2, "0")} AM - ${sender}: Need a website for my bakery.`).join("\n");
// The in-app confirmation (a modal <dialog>), never the browser's own confirm().
const confirmDialog = (page: Page) => page.getByRole("dialog");
const keepMyWork = (page: Page) => confirmDialog(page).getByRole("button", { name: "Keep my work" }).click();
const padTo = (text: string, n: number) => text + " Thanks".repeat(Math.ceil((n - text.length) / 7)).slice(0, n - text.length);

test.describe("bad and odd input", () => {
  test.beforeEach(({ page }) => page.goto("/"));

  test("whitespace only asks for a request", async ({ page }) => {
    await req(page).fill("   \n\t  ");
    await analyse(page);
    await expect(error(page)).toHaveText("Paste a project request first.");
  });

  for (const [what, text] of [
    ["only emojis", "🎉🙏👍"],
    ["one character", "a"],
  ]) {
    test(`${what} is refused as too short, and the text is kept`, async ({ page }) => {
      await req(page).fill(text);
      await analyse(page);
      await expect(error(page)).toHaveText("That's too short to review. Paste the client's message: a sentence or more.");
      await expect(req(page)).toHaveValue(text);
      await expect(status(page)).toHaveCount(0);
    });
  }

  test("exactly 4,000 characters is accepted; 4,001 is refused", async ({ page }) => {
    const exact = padTo("Need a website for my bakery.", 4000);
    expect(exact).toHaveLength(4000);
    await req(page).fill(exact + "!");
    await analyse(page);
    await expect(error(page)).toContainText("That's 4,001 characters; the limit is 4,000");
    await req(page).fill(exact);
    await expect(page.locator(".count")).toHaveText("4000 / 4000");
    await analyse(page);
    await expect(status(page)).toBeVisible();
  });

  test("a thread exactly at 20,000 characters is accepted; masking that pushes it over is explained; 20,001 is refused", async ({ page }) => {
    const exact = padTo(thread(10), 20_000);
    await req(page).fill(exact + "!");
    await analyse(page);
    await expect(error(page)).toContainText("threads or documents to 20000");
    // Masking "Priya" as "Client" adds a character per message.
    await req(page).fill(exact);
    await analyse(page);
    await expect(error(page)).toHaveText(/^Masking names and contact details made the text 20,010 characters, over the 20,000 limit/);
    await page.getByRole("switch", { name: /Mask emails/ }).uncheck();
    await analyse(page);
    await expect(page.locator(".timeline > li")).toHaveCount(10);
  });

  for (const [lang, text] of [
    ["Hindi", "नमस्ते, हमें अपनी बेकरी के लिए एक वेबसाइट चाहिए जिसमें ऑनलाइन ऑर्डर हो। बजट 20,000 रुपये है और दिवाली से पहले चाहिए।"],
    ["French", "Bonjour, nous avons besoin d'un site web moderne pour notre boulangerie avec commande en ligne avant Noël. Budget 2000 euros."],
  ]) {
    test(`a ${lang} request is analysed with a plain note that it reads English and Hinglish`, async ({ page }) => {
      await req(page).fill(text);
      await analyse(page);
      await expect(status(page)).toContainText("ClearSpec reads English and Hinglish");
      await expect(page.locator(".counts")).toBeVisible();
    });
  }

  test("an English or Hinglish request gets no language note", async ({ page }) => {
    for (const sample of ["Bakery (mixed)", "Hinglish"]) {
      await page.goto("/");
      if (await page.getByRole("button", { name: "New request" }).count()) await page.getByRole("button", { name: "New request" }).click();
      await page.locator(".samples").getByRole("button", { name: sample }).click();
      await expect(status(page)).toBeVisible();
      await expect(status(page)).not.toContainText("reads English and Hinglish");
    }
  });

  test("pasted HTML and markdown are shown as text, never run", async ({ page }) => {
    let dialogs = 0;
    page.on("dialog", (d) => {
      dialogs++;
      d.dismiss();
    });
    await req(page).fill('<script>alert(1)</script><img src=x onerror="alert(2)"> **Need** a [website](http://x.com) by 1 March 2027\n| a | b |');
    await analyse(page);
    await expect(page.locator(".original")).toContainText("<script>alert(1)</script>");
    await expect(page.locator(".original")).toContainText("**Need** a [website");
    await expect(page.locator(".original")).toContainText("](http://x.com)");
    await expect(page.locator(".original img, .original script")).toHaveCount(0);
    expect(dialogs).toBe(0);
  });
});

test.describe("the same action twice, and actions during a run", () => {
  test("double-clicking Analyse (or a sample) sends one request", async ({ page }) => {
    let calls = 0;
    page.on("request", (r) => r.url().endsWith("/api/analyze") && calls++);
    await page.goto("/");
    await req(page).fill("Need a website for my bakery.");
    await page.getByRole("button", { name: "Mark up request →" }).dblclick();
    await expect(status(page)).toBeVisible();
    expect(calls).toBe(1);
    await page.getByRole("button", { name: "New request" }).click();
    await req(page).fill(""); // typed text would make the sample ask first
    await page.locator(".samples").getByRole("button", { name: "Hinglish" }).dblclick();
    await expect(status(page)).toBeVisible();
    await expect(page.locator(".original")).toContainText("chahiye");
    expect(calls).toBe(2);
  });

  test("while a run is in progress, Analyse, the samples, upload and the mode switch are locked", async ({ page }) => {
    await slowServer(page, 2000);
    await page.goto("/");
    await req(page).fill("Need a website for my bakery.");
    await analyse(page);
    await expect(analyseBtn(page)).toHaveText("Marking up…");
    await expect(analyseBtn(page)).toBeDisabled();
    await expect(page.locator(".samples button").first()).toBeDisabled();
    await expect(page.locator('input[type="file"]')).toBeDisabled();
    await expect(page.getByRole("tab", { name: "Audit a brief" })).toBeDisabled();
    await expect(status(page)).toBeVisible();
    await expect(page.locator(".original")).toContainText("bakery"); // the request's result, not another mode's
  });

  test("the mode switch is locked while an audit runs, so the audit result can't land on the other mode", async ({ page }) => {
    await slowServer(page, 2000);
    await page.goto("/");
    await page.getByRole("tab", { name: "Audit a brief" }).click();
    await page.getByRole("button", { name: "ChatGPT bakery brief" }).click();
    await expect(page.getByRole("button", { name: "Checking…" })).toBeDisabled();
    await expect(page.getByRole("tab", { name: "Mark up a request" })).toBeDisabled();
    await expect(page.getByRole("heading", { name: "Brief audit" })).toBeVisible();
  });

  test("copying twice keeps the toast up for the second copy", async ({ page }) => {
    await page.goto("/");
    await page.locator(".samples").getByRole("button", { name: "Bakery (mixed)" }).click();
    const copyBtn = page.getByRole("button", { name: "Copy brief (Markdown)" });
    await copyBtn.click();
    await page.waitForTimeout(1200);
    await copyBtn.click();
    await page.waitForTimeout(1000); // 2.2 s after the first copy, past its 1.8 s timer
    await expect(page.locator(".toast")).toHaveText("Brief (Markdown) copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("# ");
  });

  test("Undo clicked twice undoes once; Undo after later edits asks first", async ({ page }) => {
    await page.goto("/");
    await page.locator(".samples").getByRole("button", { name: "Bakery (mixed)" }).click();
    const deadline = page.getByRole("textbox", { name: "Deadline", exact: true });
    const replyBox = page.getByRole("textbox", { name: "Client reply" });
    const undo = page.getByRole("button", { name: "Undo", exact: true });

    await replyBox.fill("The deadline is 1 November 2027.");
    await page.getByRole("button", { name: "Apply reply" }).click();
    await expect(deadline).toHaveValue("1 November 2027");
    await undo.dblclick();
    await expect(page.locator(".toast")).toHaveText("Reply undone");
    await expect(undo).toHaveCount(0);
    await expect(deadline).toHaveValue("");

    // A spec edit made after the reply survives Undo (the reply never touched it).
    await replyBox.fill("The deadline is 1 November 2027.");
    await page.getByRole("button", { name: "Apply reply" }).click();
    await page.getByRole("textbox", { name: "Audience", exact: true }).fill("Local families");
    // A review change made after the reply would be undone too, so Undo asks; "Keep my work" keeps everything.
    await page.locator(".point-unclear", { hasText: "flexible" }).locator("select").selectOption("confirmed");
    await undo.click();
    await expect(confirmDialog(page)).toContainText("Undo the reply?");
    await keepMyWork(page);
    await expect(confirmDialog(page)).toHaveCount(0);
    await expect(deadline).toHaveValue("1 November 2027");
    await undo.click();
    await confirmDialog(page).getByRole("button", { name: "Undo reply" }).click();
    await expect(deadline).toHaveValue("");
    await expect(page.getByRole("textbox", { name: "Audience", exact: true })).toHaveValue("Local families");
  });

  test("starting a new review asks before replacing one you edited", async ({ page }) => {
    await page.goto("/");
    await page.locator(".samples").getByRole("button", { name: "Bakery (mixed)" }).click();
    await page.getByRole("textbox", { name: "Deadline", exact: true }).fill("End of March");
    await page.getByRole("button", { name: "New request" }).click();
    await analyse(page);
    await expect(confirmDialog(page)).toContainText("Start a new review?");
    await keepMyWork(page);
    await expect(status(page)).toHaveCount(0);
    await expect(analyseBtn(page)).toBeEnabled();
    await page.goForward(); // the edited review is still there
    await expect(page.getByRole("textbox", { name: "Deadline", exact: true })).toHaveValue("End of March");
    await page.getByRole("button", { name: "New request" }).click();
    await analyse(page);
    await confirmDialog(page).getByRole("button", { name: "Replace" }).click();
    await expect(page.getByRole("textbox", { name: "Deadline", exact: true })).toHaveValue("");
  });

  test("the confirmation works from the keyboard: the safe choice has focus, Esc keeps the work, Enter on Replace replaces", async ({ page }) => {
    let browserDialogs = 0;
    page.on("dialog", (d) => {
      browserDialogs++;
      d.dismiss();
    });
    await page.goto("/");
    await page.locator(".samples").getByRole("button", { name: "Bakery (mixed)" }).click();
    await page.getByRole("textbox", { name: "Deadline", exact: true }).fill("End of March");
    await page.getByRole("button", { name: "New request" }).click();
    await analyse(page);
    await expect(confirmDialog(page).getByRole("button", { name: "Keep my work" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(confirmDialog(page)).toHaveCount(0);
    await expect(status(page)).toHaveCount(0);
    await analyse(page);
    await page.keyboard.press("Tab");
    await expect(confirmDialog(page).getByRole("button", { name: "Replace" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(status(page)).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Deadline", exact: true })).toHaveValue("");
    expect(browserDialogs).toBe(0);
  });
});

test.describe("Resolve", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await page.locator(".samples").getByRole("button", { name: "Bakery (mixed)" }).click();
    await expect(status(page)).toBeVisible();
  });

  test("an empty, whitespace or over-long reply is explained next to the box", async ({ page }) => {
    const alert = page.locator("#reply [role=alert]");
    await page.getByRole("button", { name: "Apply reply" }).click();
    await expect(alert).toHaveText("Paste the client's reply first.");
    await page.getByRole("textbox", { name: "Client reply" }).fill("   ");
    await page.getByRole("button", { name: "Apply reply" }).click();
    await expect(alert).toHaveText("Paste the client's reply first.");
    await page.getByRole("textbox", { name: "Client reply" }).fill("x".repeat(4001));
    await page.getByRole("button", { name: "Apply reply" }).click();
    await expect(alert).toHaveText("That reply is 4,001 characters; the limit is 4,000.");
    await page.getByRole("textbox", { name: "Client reply" }).fill(padTo("The deadline is 1 November 2027.", 4000));
    await page.getByRole("button", { name: "Apply reply" }).click();
    await expect(alert).toHaveCount(0);
    await expect(page.getByRole("textbox", { name: "Deadline", exact: true })).toHaveValue("1 November 2027");
  });

  test("a reply checked in the browser because the server failed says so in the status line", async ({ page }) => {
    await expect(status(page)).not.toContainText("Client reply:");
    await page.route("/api/analyze", (route) => route.fulfill({ status: 500, body: "Internal Server Error" }));
    await page.getByRole("textbox", { name: "Client reply" }).fill("The deadline is 1 November 2027.");
    await page.getByRole("button", { name: "Apply reply" }).click();
    await expect(page.getByRole("textbox", { name: "Deadline", exact: true })).toHaveValue("1 November 2027");
    await expect(status(page)).toContainText(
      "Client reply: The server had a problem (error 500). Showing the rules-only result, run in your browser (still fully verified).",
    );
    await page.reload();
    await expect(status(page)).toContainText("Client reply: The server had a problem");
    await page.unroute("/api/analyze");
    await page.getByRole("textbox", { name: "Client reply" }).fill("The budget is ₹40,000.");
    await page.getByRole("button", { name: "Apply reply" }).click();
    await expect(page.getByRole("textbox", { name: "Budget", exact: true })).toHaveValue("₹40,000");
    await expect(status(page)).not.toContainText("Client reply:"); // the server answered this time
  });

  test("while a reply is checked, Apply and New request are locked", async ({ page }) => {
    await slowServer(page, 2000);
    await page.getByRole("textbox", { name: "Client reply" }).fill("The deadline is 1 November 2027.");
    await page.getByRole("button", { name: "Apply reply" }).click();
    await expect(page.getByRole("button", { name: "Checking reply…" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "New request" })).toBeDisabled();
    await expect(page.getByRole("textbox", { name: "Deadline", exact: true })).toHaveValue("1 November 2027");
    await expect(page.getByRole("button", { name: "New request" })).toBeEnabled();
  });
});

test.describe("refresh and Back", () => {
  test("refresh on the start page keeps the text and settings", async ({ page }) => {
    await page.goto("/");
    await req(page).fill("Need a website for my bakery.");
    await page.getByRole("switch", { name: /Mask emails/ }).uncheck();
    await page.reload();
    await expect(req(page)).toHaveValue("Need a website for my bakery.");
    await expect(page.getByRole("switch", { name: /Mask emails/ })).not.toBeChecked();
  });

  test("refresh on the review keeps the result, your edits and the reply; Back then returns to the start page", async ({ page }) => {
    await page.goto("/");
    await page.locator(".samples").getByRole("button", { name: "Bakery (mixed)" }).click();
    await page.getByRole("textbox", { name: "Answer for Target audience", exact: true }).fill("Local families");
    await page.getByRole("textbox", { name: "Answer for Target audience", exact: true }).press("Enter");
    await page.getByRole("textbox", { name: "Client reply" }).fill("The deadline is 1 November 2027.");
    await page.getByRole("button", { name: "Apply reply" }).click();
    await expect(page.getByRole("textbox", { name: "Deadline", exact: true })).toHaveValue("1 November 2027");
    const counts = await page.locator(".counts").textContent();

    await page.reload();
    await expect(page.locator(".counts")).toHaveText(counts!);
    await expect(page.getByRole("textbox", { name: "Audience", exact: true })).toHaveValue("Local families");
    await expect(page.getByRole("textbox", { name: "Deadline", exact: true })).toHaveValue("1 November 2027");
    await expect(page.locator(".changelog")).toContainText("1 November 2027");
    await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeVisible();

    await page.goBack();
    await expect(analyseBtn(page)).toBeEnabled();
    await expect(status(page)).toHaveCount(0);
  });

  test("refresh during a run starts that run over cleanly: the text is there and nothing spins", async ({ page }) => {
    await slowServer(page, 5000);
    await page.goto("/");
    await req(page).fill("Need a website for my bakery.");
    await analyse(page);
    await expect(analyseBtn(page)).toHaveText("Marking up…");
    await page.reload();
    await expect(req(page)).toHaveValue("Need a website for my bakery.");
    await expect(analyseBtn(page)).toHaveText("Mark up request →");
    await expect(analyseBtn(page)).toBeEnabled();
  });

  test("Back from the review returns to the start page with the text; Forward brings the review back", async ({ page }) => {
    await page.goto("/");
    await req(page).fill("Need a website for my bakery by 1 March 2027.");
    await analyse(page);
    await expect(status(page)).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/localhost:3000\/$/);
    await expect(req(page)).toHaveValue("Need a website for my bakery by 1 March 2027.");
    await page.goForward();
    await expect(page.getByRole("textbox", { name: "Deadline", exact: true })).toHaveValue("1 March 2027");
    await page.getByRole("button", { name: "New request" }).click();
    await expect(req(page)).toHaveValue("Need a website for my bakery by 1 March 2027.");
  });

  test("audit: typed text survives switching modes and a refresh; refresh and Back work on the audit result", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("tab", { name: "Audit a brief" }).click();
    const request = page.getByRole("textbox", { name: "The client's request" });
    await request.fill("Need a website for my bakery.");
    await page.getByRole("tab", { name: "Mark up a request" }).click();
    await page.getByRole("tab", { name: "Audit a brief" }).click();
    await expect(request).toHaveValue("Need a website for my bakery.");
    await page.reload();
    await expect(request).toHaveValue("Need a website for my bakery.");

    await page.getByRole("button", { name: "ChatGPT bakery brief" }).click();
    await confirmDialog(page).getByRole("button", { name: "Replace" }).click(); // the typed request is replaced only after asking
    await expect(page.getByRole("heading", { name: "Brief audit" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { name: "Brief audit" })).toBeVisible();
    await page.goBack();
    await expect(page.getByRole("button", { name: "Check brief →" })).toBeEnabled();
  });

  test("saved state that can't be shown gives a Start over page, never a blank screen", async ({ page }) => {
    await page.addInitScript(() => {
      if (sessionStorage.getItem("test:broken")) return;
      sessionStorage.setItem("test:broken", "1");
      sessionStorage.setItem("clearspec:page-v2", JSON.stringify({ view: "result", result: { original: "x" } }));
    });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Something went wrong on this page." })).toBeVisible();
    await page.getByRole("button", { name: "Start over" }).click();
    await expect(analyseBtn(page)).toBeEnabled();
  });
});

test.describe("threads and audit edge cases", () => {
  test("a thread with one message is a one-message thread: its timestamp is not taken as the deadline", async ({ page }) => {
    await page.goto("/");
    await req(page).fill("12/15/26, 10:00 AM - Priya: Need a website for my bakery by 1 March 2027");
    await expect(page.locator(".detected")).toContainText("WhatsApp thread · 1 message");
    await analyse(page);
    await expect(page.locator(".timeline > li")).toHaveCount(1);
    await expect(page.getByRole("textbox", { name: "Deadline", exact: true })).toHaveValue("1 March 2027");
  });

  test("a thread where only the provider speaks says so, before and after the run", async ({ page }) => {
    await page.goto("/");
    await req(page).fill("12/15/26, 10:00 AM - You: I can build the site for ₹20,000\n12/15/26, 10:05 AM - You: Delivery in 3 weeks");
    await expect(page.locator(".detected")).toContainText("no message is from the client");
    await expect(page.locator(".detected select")).toHaveCount(0);
    await analyse(page);
    await expect(status(page)).toContainText("No message in this thread is from the client");
    await expect(page.locator(".counts")).toContainText("0 confirmed");
  });

  test("audit: masking that pushes the request or brief over its limit is explained before sending", async ({ page }) => {
    let calls = 0;
    page.on("request", (r) => r.url().endsWith("/api/analyze") && calls++);
    // Each "a@b.co" (6 characters) becomes "[email]" (7).
    const request = padTo("Need a website for my bakery. " + "Mail a@b.co. ".repeat(10), 4000);
    await page.goto("/");
    await page.getByRole("tab", { name: "Audit a brief" }).click();
    await page.getByRole("textbox", { name: "The client's request" }).fill(request);
    await page.getByRole("textbox", { name: "The brief to check" }).fill("- A website for the bakery");
    await page.getByRole("button", { name: "Check brief →" }).click();
    await expect(page.locator(".error")).toHaveText(
      "Masking contact details made the request 4,010 characters, over the 4,000 limit. Shorten it a little.",
    );
    await page.getByRole("textbox", { name: "The client's request" }).fill("Need a website for my bakery.");
    await page.getByRole("textbox", { name: "The brief to check" }).fill(padTo("- A website for the bakery. Contact a@b.co", 8000));
    await page.getByRole("button", { name: "Check brief →" }).click();
    await expect(page.locator(".error")).toHaveText("Masking contact details made the brief 8,001 characters, over the 8,000 limit. Shorten it a little.");
    expect(calls).toBe(0);
    await page.getByRole("switch", { name: /Mask emails/ }).uncheck();
    await page.getByRole("button", { name: "Check brief →" }).click();
    await expect(page.getByRole("heading", { name: "Brief audit" })).toBeVisible();
  });

  test("audit: a brief identical to the request is all Supported", async ({ page }) => {
    const text = "Need a website for my bakery with online ordering. Budget ₹40,000. Deadline 1 March 2027.";
    await page.goto("/");
    await page.getByRole("tab", { name: "Audit a brief" }).click();
    await page.getByRole("textbox", { name: "The client's request" }).fill(text);
    await page.getByRole("textbox", { name: "The brief to check" }).fill(text);
    await page.getByRole("button", { name: "Check brief →" }).click();
    await expect(page.locator(".counts")).toHaveText(/^[1-9]\d* supported 0 assumed 0 contradicted$/);
  });

  test("audit: emoji-only input and a brief over 8,000 characters are refused; exactly 8,000 is checked", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("tab", { name: "Audit a brief" }).click();
    const check = page.getByRole("button", { name: "Check brief →" });
    await page.getByRole("textbox", { name: "The client's request" }).fill("🎉");
    await page.getByRole("textbox", { name: "The brief to check" }).fill("👍");
    await check.click();
    await expect(page.locator(".error")).toHaveText("The request is too short to check. Paste a sentence or more.");
    await page.getByRole("textbox", { name: "The client's request" }).fill("Need a website for my bakery.");
    const brief = padTo("- A website for the bakery", 8000);
    await page.getByRole("textbox", { name: "The brief to check" }).fill(brief + "!");
    await check.click();
    await expect(page.locator(".error")).toHaveText("The brief is 8,001 characters; the limit is 8,000.");
    await page.getByRole("textbox", { name: "The brief to check" }).fill(brief);
    await check.click();
    await expect(page.getByRole("heading", { name: "Brief audit" })).toBeVisible();
  });
});

test.describe("files", () => {
  test.beforeEach(({ page }) => page.goto("/"));
  const buf = (name: string, data: Buffer | string, mimeType = "application/octet-stream") => ({ name, mimeType, buffer: Buffer.from(data) });

  for (const [what, file, message] of [
    ["an empty PDF", buf("empty.pdf", ""), "That file is empty."],
    ["an empty DOCX", buf("empty.docx", ""), "That file is empty."],
    ["a 0-byte TXT", buf("empty.txt", "", "text/plain"), "That file is empty."],
    ["a PNG", buf("photo.png", "\x89PNG\r\n\x1a\n", "image/png"), "ClearSpec reads PDF, DOCX and TXT files. For anything else, copy the text into the box instead."],
    ["an .exe renamed .pdf", buf("setup.pdf", Buffer.concat([Buffer.from("MZ\x90\x00"), Buffer.alloc(2000, 1)])), "That file looks damaged or isn't really a PDF."],
    ["an .exe renamed .txt", buf("setup.txt", Buffer.concat([Buffer.from("MZ\x90\x00"), Buffer.alloc(200, 0)]), "text/plain"), "That doesn't look like a text file."],
    ["a corrupt PDF", buf("corrupt.pdf", "%PDF-1.7\n1 0 obj << /Type /Catalog >> garbage"), "That file looks damaged or isn't really a PDF."],
    ["a corrupt DOCX", buf("corrupt.docx", "PK\x03\x04 not really a zip"), "That file looks damaged or isn't really a Word document."],
    ["a password-protected PDF", fixture("protected.pdf"), "This PDF is password-protected. Remove the password, or copy the text into the box instead."],
    ["a scanned PDF with no text", fixture("scanned.pdf"), "There's no text in that file. If it's a scan or a photo, copy the text into the box instead."],
  ] as const) {
    test(`${what} is refused with a plain message and the upload button recovers`, async ({ page }) => {
      await upload(page, file);
      await expect(error(page)).toContainText(message);
      await expect(page.locator(".upload")).toHaveText("Upload PDF, DOCX or TXT");
      await expect(req(page)).toHaveValue("");
      await upload(page, fixture("whatsapp-thread.txt")); // a good file still works afterwards
      await expect(error(page)).toHaveCount(0);
      await expect(page.locator(".detected")).toContainText("WhatsApp thread · 5 messages");
    });
  }

  test("a TXT of exactly 2 MB is read (then explained as over the text limit); 1 byte more is refused", async ({ page }) => {
    const big = Buffer.alloc(2 * 1024 * 1024, "Need a website. ");
    await upload(page, buf("big.txt", Buffer.concat([big, Buffer.from("!")]), "text/plain"));
    await expect(error(page)).toHaveText("That file is 2.0 MB; the limit is 2 MB.");
    await upload(page, buf("big.txt", big, "text/plain"));
    await expect(req(page)).toHaveValue(/^Need a website\. /);
    await expect(error(page)).toHaveCount(0);
    await analyse(page);
    await expect(error(page)).toContainText("limited to");
  });

  test("uploading over typed text asks first; Keep my work keeps the text", async ({ page }) => {
    await req(page).fill("My own notes from the call");
    await upload(page, fixture("whatsapp-thread.txt"));
    await expect(confirmDialog(page)).toContainText("Replace the text in the box with whatsapp-thread.txt?");
    await expect(page.locator(".upload")).toHaveText("Upload PDF, DOCX or TXT"); // reading is done while it asks
    await keepMyWork(page);
    await expect(req(page)).toHaveValue("My own notes from the call");
    await upload(page, fixture("whatsapp-thread.txt"));
    await confirmDialog(page).getByRole("button", { name: "Replace" }).click();
    await expect(req(page)).toHaveValue(readFileSync(fixture("whatsapp-thread.txt"), "utf8"));
  });
});

test.describe("samples ask before replacing typed text", () => {
  test("request mode: Keep my work keeps the text; Replace runs the sample; another sample's text is not asked about", async ({ page }) => {
    await page.goto("/");
    await req(page).fill("My own notes from the call");
    await page.locator(".samples").getByRole("button", { name: "Hinglish" }).click();
    await expect(confirmDialog(page)).toContainText("Replace the text in the box with the “Hinglish” sample?");
    await keepMyWork(page);
    await expect(req(page)).toHaveValue("My own notes from the call");
    await expect(status(page)).toHaveCount(0);
    await page.locator(".samples").getByRole("button", { name: "Hinglish" }).click();
    await confirmDialog(page).getByRole("button", { name: "Replace" }).click();
    await expect(page.locator(".original")).toContainText("chahiye");
    // The box now holds a sample, not the user's text: the next sample runs without asking.
    await page.getByRole("button", { name: "New request" }).click();
    await page.locator(".samples").getByRole("button", { name: "Bakery (mixed)" }).click();
    await expect(page.locator(".original")).toContainText("bakery");
    await expect(confirmDialog(page)).toHaveCount(0);
  });

  test("audit mode: Keep my work keeps both boxes; Replace runs the sample", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("tab", { name: "Audit a brief" }).click();
    await page.locator("#audit-brief").fill("- My own brief line");
    await page.getByRole("button", { name: "ChatGPT bakery brief" }).click();
    await expect(confirmDialog(page)).toContainText("Replace the text in both boxes with the “ChatGPT bakery brief” sample?");
    await keepMyWork(page);
    await expect(page.locator("#audit-brief")).toHaveValue("- My own brief line");
    await expect(page.locator("#audit-req")).toHaveValue("");
    await page.getByRole("button", { name: "ChatGPT bakery brief" }).click();
    await confirmDialog(page).getByRole("button", { name: "Replace" }).click();
    await expect(page.getByRole("heading", { name: "Brief audit" })).toBeVisible();
  });
});

test.describe("network failures", () => {
  test("offline: the analysis runs in the browser and says so; a PDF can't load its reader and says so", async ({ page, context }) => {
    await page.goto("/");
    await context.setOffline(true);
    await upload(page, fixture("long-brief.pdf"));
    await expect(error(page)).toHaveText("Couldn't load the file reader. Check your connection and try again.");
    await expect(page.locator(".upload")).toHaveText("Upload PDF, DOCX or TXT");
    await page.locator(".samples").getByRole("button", { name: "Hinglish" }).click();
    await expect(status(page)).toContainText("You're offline. Showing the rules-only result");
    await context.setOffline(false);
  });

  for (const [what, reply, message] of [
    ["HTTP 500", { status: 500, body: "Internal Server Error" }, "The server had a problem (error 500)."],
    ["an HTML page instead of JSON", { status: 200, contentType: "text/html", body: "<html>Sign in to Wi-Fi</html>" }, "The server sent an unexpected answer."],
    ["JSON of the wrong shape", { status: 200, json: { error: "weird" } }, "The server sent an unexpected answer."],
    ["HTTP 429", { status: 429, json: { error: "Too many requests." } }, "lot of requests this minute"],
  ] as const) {
    test(`${what}: still a result, with a plain explanation`, async ({ page }) => {
      await page.route("/api/analyze", (route) => route.fulfill(reply));
      await page.goto("/");
      await page.locator(".samples").getByRole("button", { name: "Bakery (mixed)" }).click();
      await expect(status(page)).toContainText(message);
      await expect(page.locator(".counts")).toContainText("4 confirmed");
    });
  }

  test("a server that never answers is cut off after 20 s with a result, not a stuck spinner", async ({ page }) => {
    test.setTimeout(60_000);
    await page.route("/api/analyze", () => {}); // never answers
    await page.goto("/");
    await page.locator(".samples").getByRole("button", { name: "Bakery (mixed)" }).click();
    await expect(analyseBtn(page)).toHaveText("Marking up…");
    await expect(status(page)).toContainText("The server took longer than 20 s.", { timeout: 30_000 });
  });

  test("slow network: the run finishes and nothing is sent twice", async ({ page }) => {
    let calls = 0;
    page.on("request", (r) => r.url().endsWith("/api/analyze") && calls++);
    await slowServer(page, 4000);
    await page.goto("/");
    await page.locator(".samples").getByRole("button", { name: "Bakery (mixed)" }).click();
    await page.locator(".samples").getByRole("button", { name: "Bakery (mixed)" }).click({ force: true }); // disabled: ignored
    await expect(status(page)).toBeVisible({ timeout: 10_000 });
    expect(calls).toBe(1);
  });
});
