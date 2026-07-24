import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.PWA_BASE_URL ?? "https://dashboard.reintersect.localhost:1355";

export default defineConfig({
  testDir: "./e2e/pwa",
  testMatch: "**/*.pwa.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: "list",
  timeout: 45_000,
  use: {
    baseURL,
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
        channel: "chrome",
      },
    },
  ],
});
