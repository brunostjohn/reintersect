import { defineConfig, devices } from "@playwright/test";

delete process.env.LOOPS_API_KEY;

const PIPE_STDIO = process.env.PLAYWRIGHT_PIPE_STDIO !== "false";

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

const SHARED_URL = `http://127.0.0.1:${e2ePort("SHARED", 5179)}`;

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

process.env.DATABASE_URL = COMMON_BACKEND_ENV.DATABASE_URL;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 3 : undefined,
  globalTimeout: process.env.CI ? 30 * 60 * 1000 : undefined,
  globalSetup: process.env.KNIP_RUNNING ? undefined : "./e2e/setup/fakeServers.ts",
  reporter: getReporter(),
  use: {
    baseURL: SHARED_URL,
    colorScheme: "dark",
    trace: "on-first-retry",
    screenshot: "on-first-failure",
    video: "on-first-retry",
  },
  projects: [
    {
      name: "setup",
      testMatch: /\.setup\.ts$/,
    },
    {
      name: "chromium",
      testIgnore: ["**/authenticated/**"],
      use: { ...devices["Desktop Chrome"] },
      dependencies: ["setup"],
    },
    {
      name: "authenticated chromium",
      testDir: "./e2e/authenticated",
      use: { ...devices["Desktop Chrome"] },
      dependencies: ["setup"],
    },
    {
      name: "firefox",
      testIgnore: ["**/authenticated/**"],
      use: { ...devices["Desktop Firefox"] },
      dependencies: ["setup"],
    },
    {
      name: "webkit",
      testIgnore: ["**/authenticated/**"],
      use: { ...devices["Desktop Safari"] },
      dependencies: ["setup"],
    },
  ],

  webServer: {
    command: "node_modules/.bin/bun packages/dev-stack/src/index.ts e2e-services",
    name: "e2e services",
    reuseExistingServer: false,
    timeout: 300 * 1000,
    cwd: "../../",
    url: `${SHARED_URL}/robots.txt`,
    stdout: PIPE_STDIO ? "pipe" : "ignore",
    stderr: PIPE_STDIO ? "pipe" : "ignore",
    env: {
      ...process.env,
      ...COMMON_BACKEND_ENV,
      AXIOM_DATASET: "dev-reintersect-backend",
      IN_PLAYWRIGHT: "true",
      STACK_E2E_APP: "shared",
      E2E_LOADTEST_SEED: "0",
    },
    gracefulShutdown: {
      signal: "SIGTERM",
      timeout: 180_000,
    },
  },
});
