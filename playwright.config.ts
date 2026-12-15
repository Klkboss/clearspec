import { defineConfig, devices } from "@playwright/test";

// End-to-end tests run against the production build (`npm run build` first).
// LLM_API_KEY is blanked so results are deterministic (rules-only), locally and in CI.
export default defineConfig({
  testDir: "e2e",
  testMatch: "*.e2e.ts",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://localhost:3000",
    permissions: ["clipboard-read", "clipboard-write"],
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: "npm run start",
    url: "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
    // The suite sends more than the production limit of 20 requests a minute from one IP.
    env: { LLM_API_KEY: "", RATE_LIMIT_PER_MIN: "1000" },
  },
});
