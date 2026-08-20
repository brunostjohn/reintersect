import { createRequire } from "node:module";
import { defineConfig, devices } from "@playwright/test";

delete process.env.LOOPS_API_KEY;

const PIPE_STDIO = process.env.PLAYWRIGHT_PIPE_STDIO !== "false";

const require = createRequire(import.meta.url);

const e2ePort = (name: string, fallback: number) =>
  process.env[`STACK_E2E_${name}_PORT`] ?? String(fallback);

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
process.env.REDIS_URL = COMMON_BACKEND_ENV.REDIS_URL;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: "list",
  timeout: 60_000,
  globalSetup: process.env.KNIP_RUNNING ? undefined : require.resolve("./e2e/setup/global.setup"),
  use: {
    baseURL: COMMON_BACKEND_ENV.DASHBOARD_URL,
    colorScheme: "dark",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "auth setup",
      testMatch: /auth\.setup\.ts$/,
    },
    {
      name: "flagoff chromium",
      testDir: "./e2e/flagoff",
      testMatch: "**/*.flagoff.ts",
      use: { ...devices["Desktop Chrome"] },
      dependencies: ["auth setup"],
    },
  ],

  webServer: {
    command: "pnpm stack e2e-services",
    name: "flagoff e2e services",
    reuseExistingServer: false,
    timeout: 300 * 1000,
    cwd: "../../",
    url: COMMON_BACKEND_ENV.DASHBOARD_URL,
    stdout: PIPE_STDIO ? "pipe" : "ignore",
    stderr: PIPE_STDIO ? "pipe" : "ignore",
    env: {
      ...process.env,
      ...COMMON_BACKEND_ENV,
      AXIOM_DATASET: "dev-reintersect-backend",
      IN_PLAYWRIGHT: "true",
      VITE_PLAYWRIGHT_FORCE_NON_DEV_FEATURE_FLAGS: "true",
    },
    gracefulShutdown: {
      signal: "SIGTERM",
      timeout: 180_000,
    },
  },
});
