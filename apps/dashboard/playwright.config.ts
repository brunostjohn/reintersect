import { createRequire } from "node:module";
import { defineConfig, devices } from "@playwright/test";

// Infisical injects developer secrets into the Playwright process. E2E servers
// use LoopsTestServiceLayer and must never inherit a live Loops credential.
delete process.env.LOOPS_API_KEY;

const PIPE_STDIO = process.env.PLAYWRIGHT_PIPE_STDIO !== "false";

const require = createRequire(import.meta.url);

const isSharded =
  process.env.PLAYWRIGHT_SHARD_INDEX !== undefined &&
  process.env.PLAYWRIGHT_SHARD_TOTAL !== undefined;

const e2ePort = (name: string, fallback: number) =>
  process.env[`STACK_E2E_${name}_PORT`] ?? String(fallback);

const getReporter = () => {
  if (isSharded) return "blob";
  if (process.env.GITHUB_ACTIONS) return "json";
  if (!process.stdout.isTTY) return "list";
  return "html";
};

const COMMON_BACKEND_ENV = {
  APP_ENV: "development",
  DASHBOARD_URL: `http://127.0.0.1:${e2ePort("DASHBOARD", 5177)}`,
  MEILISEARCH_URL: `http://127.0.0.1:${e2ePort("MEILISEARCH", 7707)}`,
  MEILISEARCH_MASTER_KEY: "masterKey",
  REDIS_URL: `redis://127.0.0.1:${e2ePort("REDIS", 6377)}`,
  BACKEND_URL: `http://127.0.0.1:${e2ePort("BACKEND", 3007)}`,
  WORKER_URL: `http://127.0.0.1:${e2ePort("WORKER", 3008)}`,
  ZERO_CACHE_URL: `http://127.0.0.1:${e2ePort("ZERO", 4747)}`,
  DATABASE_URL: `postgresql://postgres:postgres@127.0.0.1:${e2ePort("POSTGRES", 5437)}/postgres`,
  APP_STAGE: "local-dev",
};

// Make the E2E DATABASE_URL available to test fixtures (e.g. db.ts) that run
// inside the Playwright test-runner process, not inside a webServer child.
process.env.DATABASE_URL = COMMON_BACKEND_ENV.DATABASE_URL;
process.env.REDIS_URL = COMMON_BACKEND_ENV.REDIS_URL;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 3 : undefined,
  globalTimeout: process.env.CI ? 30 * 60 * 1000 : undefined,
  globalSetup: process.env.KNIP_RUNNING ? undefined : require.resolve("./e2e/setup/global.setup"),
  reporter: getReporter(),
  use: {
    baseURL: COMMON_BACKEND_ENV.DASHBOARD_URL,
    // The dashboard follows the OS colour scheme, and Playwright's default is light.
    // Pin dark so the suite exercises one deterministic theme; switching it is a
    // deliberate choice, not a side effect of a browser default.
    colorScheme: "dark",
    trace: "on-first-retry",
    screenshot: "on-first-failure",
    video: "on-first-retry",
  },
  projects: [
    {
      name: "auth setup",
      testMatch: /auth\.setup\.ts$/,
    },
    {
      name: "authenticated chromium",
      testDir: "./e2e/authenticated",
      testIgnore: ["**/settings/apiKeys.spec.ts", "**/virtual/**"],
      use: { ...devices["Desktop Chrome"], permissions: ["clipboard-read", "clipboard-write"] },
      dependencies: ["auth setup"],
    },
    {
      name: "virtual chromium",
      testDir: "./e2e/authenticated/virtual",
      workers: 1,
      use: { ...devices["Desktop Chrome"], permissions: ["clipboard-read", "clipboard-write"] },
      dependencies: ["auth setup"],
    },
    {
      name: "authenticated firefox",
      testDir: "./e2e/authenticated",
      testIgnore: [
        "**/settings/apiKeys.spec.ts",
        "**/virtual/**",
        "**/agents/sharing/multiplayer/**",
      ],
      use: { ...devices["Desktop Firefox"] },
      dependencies: ["auth setup"],
    },
    {
      name: "authenticated webkit",
      testDir: "./e2e/authenticated",
      testIgnore: [
        "**/settings/apiKeys.spec.ts",
        "**/virtual/**",
        "**/agents/sharing/multiplayer/**",
      ],
      use: { ...devices["Desktop Safari"] },
      dependencies: ["auth setup"],
    },
    {
      name: "public API",
      testDir: "./e2e/public-api",
      dependencies: ["auth setup"],
    },
    {
      name: "public API browser",
      testDir: "./e2e/authenticated/settings",
      testMatch: "apiKeys.spec.ts",
      use: { ...devices["Desktop Chrome"], permissions: ["clipboard-read", "clipboard-write"] },
      dependencies: ["auth setup"],
    },
    {
      name: "perf chromium",
      testDir: "./e2e/perf",
      testMatch: "**/*.perf.ts",
      fullyParallel: false,
      retries: 0,
      use: { ...devices["Desktop Chrome"], actionTimeout: 15_000 },
      dependencies: ["auth setup"],
    },
    {
      name: "connect chromium",
      testDir: "./e2e/connect",
      use: { ...devices["Desktop Chrome"], permissions: ["clipboard-read", "clipboard-write"] },
    },
    {
      name: "chromium",
      testIgnore: ["**/authenticated/**", "**/public-api/**", "**/connect/**"],
      use: { ...devices["Desktop Chrome"] },
    },

    {
      name: "firefox",
      testIgnore: ["**/authenticated/**", "**/public-api/**", "**/connect/**"],
      use: { ...devices["Desktop Firefox"] },
    },

    {
      name: "webkit",
      testIgnore: ["**/authenticated/**", "**/public-api/**", "**/connect/**"],
      use: { ...devices["Desktop Safari"] },
    },

    /* Test against mobile viewports. */
    // {
    //   name: 'Mobile Chrome',
    //   use: { ...devices['Pixel 5'] },
    // },
    // {
    //   name: 'Mobile Safari',
    //   use: { ...devices['iPhone 12'] },
    // },

    /* Test against branded browsers. */
    // {
    //   name: 'Microsoft Edge',
    //   use: { ...devices['Desktop Edge'], channel: 'msedge' },
    // },
    // {
    //   name: 'Google Chrome',
    //   use: { ...devices['Desktop Chrome'], channel: 'chrome' },
    // },
  ],

  webServer: {
    // Playwright signals this command's whole process group on shutdown. A pnpm (or any
    // package-manager) wrapper in that group exits on the signal and takes the Effect
    // runtime down with it, so no scope finalizer runs and every managed E2E server is
    // orphaned on its leased port. Invoke the controller binary directly.
    command: "node_modules/.bin/bun packages/dev-stack/src/index.ts e2e-services",
    name: "e2e services",
    reuseExistingServer: false,
    timeout: 300 * 1000,
    cwd: "../../",
    url: `${COMMON_BACKEND_ENV.DASHBOARD_URL}/favicon.png`,
    stdout: PIPE_STDIO ? "pipe" : "ignore",
    stderr: PIPE_STDIO ? "pipe" : "ignore",
    env: {
      ...process.env,
      ...COMMON_BACKEND_ENV,
      AXIOM_DATASET: "dev-reintersect-backend",
      IN_PLAYWRIGHT: "true",
      AGENT_ATTENTION_NOTIFICATION_DELAY: "3 seconds",
    },
    gracefulShutdown: {
      signal: "SIGTERM",
      timeout: 180_000,
    },
  },
});
