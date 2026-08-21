import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.PWA_BASE_URL ?? "https://dashboard.reintersect.localhost:1355";

const channel =
  process.env.PWA_CHANNEL === "chromium" ? undefined : (process.env.PWA_CHANNEL ?? "chrome");

export default defineConfig({
  testDir: "./e2e/pwa",
  testMatch: "**/*.pwa.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: process.env.GITHUB_ACTIONS ? "json" : "list",
  timeout: 45_000,
  use: {
    baseURL,
    // Matches playwright.config.ts — pin the theme rather than inherit Playwright's
    // light default, so PWA runs stay deterministic once the app follows the OS.
    colorScheme: "dark",
    serviceWorkers: "allow",
    ignoreHTTPSErrors: false,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "pwa chrome",
      use: {
        ...devices["Desktop Chrome"],
        channel,
      },
    },
  ],
});
