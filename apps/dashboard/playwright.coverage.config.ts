import { defineConfig, devices } from "@playwright/test";
import base from "./playwright.config";

export default defineConfig({
  ...base,
  testDir: "./e2e/coverageProbe",
  testMatch: "**/*.probe.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"], ["json", { outputFile: "test-results/coverage-probe.json" }]],
  projects: [{ name: "coverage chromium", use: devices["Desktop Chrome"] }],
});
