import { createRequire } from "node:module";
import { defineConfig, devices } from "@playwright/test";

// Infisical injects developer secrets into the Playwright process. E2E servers
// use LoopsTestServiceLayer and must never inherit a live Loops credential.
delete process.env.LOOPS_API_KEY;

const PIPE_STDIO = true;

const require = createRequire(import.meta.url);

const isSharded =
  process.env.PLAYWRIGHT_SHARD_INDEX !== undefined &&
  process.env.PLAYWRIGHT_SHARD_TOTAL !== undefined;

const getReporter = () => {
  if (isSharded) return "blob";
  if (process.env.GITHUB_ACTIONS) return "json";
  return "html";
};

const COMMON_BACKEND_ENV = {
  APP_ENV: "development",
  DASHBOARD_URL: "http://localhost:5177",
  MEILISEARCH_URL: "http://localhost:7707",
  MEILISEARCH_MASTER_KEY: "masterKey",
  REDIS_URL: "redis://localhost:6377",
  BACKEND_URL: "http://localhost:3007",
  WORKER_URL: "http://localhost:3008",
  ZERO_CACHE_URL: "http://localhost:4747",
  DATABASE_URL: "postgresql://postgres:postgres@localhost:5437/postgres",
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
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  globalSetup: process.env.KNIP_RUNNING ? undefined : require.resolve("./e2e/setup/global.setup"),
  globalTeardown: process.env.KNIP_RUNNING
    ? undefined
    : require.resolve("./e2e/setup/global.teardown"),
  reporter: getReporter(),
  use: {
    baseURL: COMMON_BACKEND_ENV.DASHBOARD_URL,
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
      testIgnore: "**/settings/apiKeys.spec.ts",
      use: { ...devices["Desktop Chrome"], permissions: ["clipboard-read", "clipboard-write"] },
      dependencies: ["auth setup"],
    },
    {
      name: "authenticated firefox",
      testDir: "./e2e/authenticated",
      testIgnore: "**/settings/apiKeys.spec.ts",
      use: { ...devices["Desktop Firefox"] },
      dependencies: ["auth setup"],
    },
    {
      name: "authenticated webkit",
      testDir: "./e2e/authenticated",
      testIgnore: "**/settings/apiKeys.spec.ts",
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
      name: "chromium",
      testIgnore: ["**/authenticated/**", "**/public-api/**"],
      use: { ...devices["Desktop Chrome"] },
    },

    {
      name: "firefox",
      testIgnore: ["**/authenticated/**", "**/public-api/**"],
      use: { ...devices["Desktop Firefox"] },
    },

    {
      name: "webkit",
      testIgnore: ["**/authenticated/**", "**/public-api/**"],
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

  webServer: [
    {
      // docker containers
      command: "docker compose -p reintersect-e2e-test -f ../../compose.test.yml up",
      name: "containers",
      reuseExistingServer: false,
      timeout: 240 * 1000,
      port: 7707,
      stdout: PIPE_STDIO ? "pipe" : "ignore",
      stderr: PIPE_STDIO ? "pipe" : "ignore",
      gracefulShutdown: {
        signal: "SIGTERM",
        timeout: 120_000,
      },
    },
    {
      // frontend
      command: "pnpm vite build && pnpm vite preview --port 5177",
      name: "frontend",
      reuseExistingServer: false,
      timeout: 120 * 1000,
      cwd: "./",
      url: COMMON_BACKEND_ENV.DASHBOARD_URL,
      env: {
        VITE_PLAYWRIGHT: "true",
      },
      gracefulShutdown: {
        signal: "SIGINT",
        timeout: 120_000,
      },
    },
    {
      // backend
      command: "bun run src/index.ts",
      cwd: "../backend",
      name: "backend",
      reuseExistingServer: false,
      url: `${COMMON_BACKEND_ENV.BACKEND_URL}/healthz`,
      stdout: PIPE_STDIO ? "pipe" : "ignore",
      stderr: PIPE_STDIO ? "pipe" : "ignore",
      timeout: 120 * 1000,
      gracefulShutdown: {
        signal: "SIGINT",
        timeout: 120_000,
      },
      env: {
        ...process.env,
        ...COMMON_BACKEND_ENV,
        AXIOM_DATASET: "dev-reintersect-backend",
        IN_PLAYWRIGHT: "true",
      },
    },
    {
      // worker
      command: "bun run src/index.ts",
      cwd: "../background-jobs",
      name: "worker",
      reuseExistingServer: false,
      url: `${COMMON_BACKEND_ENV.WORKER_URL}/healthz`,
      stdout: PIPE_STDIO ? "pipe" : "ignore",
      stderr: PIPE_STDIO ? "pipe" : "ignore",
      timeout: 120 * 1000,
      gracefulShutdown: {
        signal: "SIGINT",
        timeout: 120_000,
      },
      env: {
        ...process.env,
        ...COMMON_BACKEND_ENV,
        AXIOM_DATASET: "dev-reintersect-backend",
        IN_PLAYWRIGHT: "true",
        REINTERSECT_WORKER: "1",
      },
    },
    {
      // zero cache
      command: `pnpm prisma db push --accept-data-loss --force-reset && pnpm prisma db seed && bun ../../apps/backend/scripts/meiliSetupE2e.ts && pnpm exec zero-cache-dev --query-url ${COMMON_BACKEND_ENV.BACKEND_URL}/zero/queries --mutate-url ${COMMON_BACKEND_ENV.BACKEND_URL}/zero/push`,
      cwd: "../../packages/database",
      name: "zero cache",
      reuseExistingServer: false,
      url: `${COMMON_BACKEND_ENV.ZERO_CACHE_URL}/`,
      stdout: PIPE_STDIO ? "pipe" : "ignore",
      stderr: PIPE_STDIO ? "pipe" : "ignore",
      timeout: 120 * 1000,
      env: {
        APP_STAGE: COMMON_BACKEND_ENV.APP_STAGE,
        DATABASE_URL: "postgresql://postgres:postgres@localhost:5437/postgres",
        IN_PLAYWRIGHT: "true",
        MEILISEARCH_MASTER_KEY: COMMON_BACKEND_ENV.MEILISEARCH_MASTER_KEY,
        MEILISEARCH_URL: COMMON_BACKEND_ENV.MEILISEARCH_URL,
        ZERO_UPSTREAM_DB: "postgresql://postgres:postgres@localhost:5437/postgres",
        ZERO_QUERY_FORWARD_COOKIES: "true",
        ZERO_MUTATE_FORWARD_COOKIES: "true",
        ZERO_QUERY_URL: `${COMMON_BACKEND_ENV.BACKEND_URL}/zero/queries`,
        ZERO_MUTATE_URL: `${COMMON_BACKEND_ENV.BACKEND_URL}/zero/push`,
        ZERO_REPLICA_FILE: "/tmp/e2e-test-sync-replica.db",
        ZERO_PORT: "4747",
      },
      gracefulShutdown: {
        signal: "SIGINT",
        timeout: 120_000,
      },
    },
  ],
});
