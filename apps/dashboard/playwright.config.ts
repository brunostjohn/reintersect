import { defineConfig, devices } from "@playwright/test";
import { createRequire } from "node:module";

const PIPE_STDIO = true;

const require = createRequire(import.meta.url);

const COMMON_BACKEND_ENV = {
  SST_RESOURCE_App: JSON.stringify({ value: "dashboard" }),
  SST_RESOURCE_BackendRedis: JSON.stringify({
    host: "localhost",
    port: 6377,
  }),
  SST_RESOURCE_BackendDatabase: JSON.stringify({
    host: "localhost",
    port: 5437,
    username: "postgres",
    password: "postgres",
    database: "postgres",
  }),
  SST_RESOURCE_AI_KEY: JSON.stringify({
    value: process.env.AI_KEY!,
  }),
  SST_RESOURCE_AI_PROVIDER: JSON.stringify({ value: "openrouter" }),
  SST_RESOURCE_INTERCOM_API_SECRET: JSON.stringify({ value: process.env.INTERCOM_API_SECRET! }),
  SST_RESOURCE_INTERCOM_HMAC_KEY: JSON.stringify({ value: process.env.INTERCOM_HMAC_KEY! }),
  MEILISEARCH_URL: "http://localhost:7707",
  APP_STAGE: "local-dev",
  SST_RESOURCE_MEILISEARCH_MASTER_KEY: JSON.stringify({ value: "masterKey" }),
  SST_RESOURCE_POSTHOG_API_TOKEN: JSON.stringify({ value: process.env.POSTHOG_API_TOKEN! }),
  SST_RESOURCE_STRIPE_SECRET_KEY_V2: JSON.stringify({ value: process.env.STRIPE_SECRET_KEY_V2! }),
  SST_RESOURCE_STRIPE_WEBHOOK_SECRET_V2: JSON.stringify({
    value: process.env.STRIPE_WEBHOOK_SECRET_V2!,
  }),
  SST_RESOURCE_AXIOM_TOKEN: JSON.stringify({ value: process.env.AXIOM_TOKEN! }),
  AXIOM_DATASET: process.env.AXIOM_DATASET!,
  SST_RESOURCE_SENTRY_DSN: JSON.stringify({ value: process.env.SENTRY_DSN! }),
  SST_RESOURCE_SENTRY_ORG: JSON.stringify({ value: process.env.SENTRY_ORG! }),
  SST_RESOURCE_SENTRY_PROJECT_ID: JSON.stringify({ value: process.env.SENTRY_PROJECT_ID! }),
  SST_RESOURCE_CLOUDFRONT_KEYPAIR_ID: JSON.stringify({ value: process.env.CLOUDFRONT_KEYPAIR_ID! }),
  SST_RESOURCE_CLOUDFRONT_PRIVATE_KEY_BASE64_ENCODED: JSON.stringify({
    value: process.env.CLOUDFRONT_PRIVATE_KEY_BASE64_ENCODED!,
  }),
  SST_RESOURCE_ApolloBucket: JSON.stringify({ name: "apollo" }),
  SST_RESOURCE_AphroditeBucket: JSON.stringify({ name: "aphrodite" }),
  SST_RESOURCE_RESEND_API_KEY: JSON.stringify({ value: process.env.RESEND_API_KEY! }),
  SST_RESOURCE_FEATUREBASE_JWT_SECRET: JSON.stringify({
    value: process.env.FEATUREBASE_JWT_SECRET!,
  }),
  SST_RESOURCE_FEATUREBASE_USER_HASH_KEY: JSON.stringify({
    value: process.env.FEATUREBASE_USER_HASH_KEY!,
  }),
  AWS_ACCESS_KEY_ID: process.env.AWS_ACCESS_KEY_ID!,
  AWS_SECRET_ACCESS_KEY: process.env.AWS_SECRET_ACCESS_KEY!,
  WORKFLOW_TARGET_WORLD: "@workflow/world-postgres",
  WORKFLOW_POSTGRES_URL: "postgresql://postgres:postgres@localhost:5437/postgres",
  WORKFLOW_EMBEDDED_BASE_URL: "http://localhost:3007",
  RUNNING_IN_SST_DEV: "1",
  BETTER_AUTH_URL: "http://localhost:3007",
};

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  globalSetup: require.resolve("./e2e/setup/global.setup"),
  globalTeardown: require.resolve("./e2e/setup/global.teardown"),
  reporter: "html",
  use: {
    baseURL: "http://localhost:5177",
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
      use: { ...devices["Desktop Chrome"] },
      dependencies: ["auth setup"],
    },
    {
      name: "authenticated firefox",
      testDir: "./e2e/authenticated",
      use: { ...devices["Desktop Firefox"] },
      dependencies: ["auth setup"],
    },
    {
      name: "authenticated webkit",
      testDir: "./e2e/authenticated",
      use: { ...devices["Desktop Safari"] },
      dependencies: ["auth setup"],
    },
    {
      name: "chromium",
      testIgnore: "**/authenticated/**",
      use: { ...devices["Desktop Chrome"] },
    },

    {
      name: "firefox",
      testIgnore: "**/authenticated/**",
      use: { ...devices["Desktop Firefox"] },
    },

    {
      name: "webkit",
      testIgnore: "**/authenticated/**",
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
        timeout: 10000,
      },
    },
    {
      // frontend
      command: "pnpm vite build && pnpm vite preview --port 5177",
      name: "frontend",
      reuseExistingServer: false,
      timeout: 120 * 1000,
      cwd: "./",
      port: 5177,
      env: {
        VITE_PLAYWRIGHT: "true",
      },
    },
    {
      // backend
      command: "bun run src/index.ts",
      cwd: "../backend",
      name: "backend",
      reuseExistingServer: false,
      port: 3007,
      stdout: PIPE_STDIO ? "pipe" : "ignore",
      stderr: PIPE_STDIO ? "pipe" : "ignore",
      env: {
        IN_PLAYWRIGHT: "true",
        ...COMMON_BACKEND_ENV,
      },
    },
    {
      // worker
      command: "bun run src/worker/index.ts",
      cwd: "../backend",
      name: "worker",
      reuseExistingServer: false,
      port: 3008,
      stdout: PIPE_STDIO ? "pipe" : "ignore",
      stderr: PIPE_STDIO ? "pipe" : "ignore",
      env: {
        IN_PLAYWRIGHT: "true",
        ...COMMON_BACKEND_ENV,
        REINTERSECT_WORKER: "1",
      },
    },
  ],
});
