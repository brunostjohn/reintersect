import { defineConfig, devices } from "@playwright/test";
import { createRequire } from "node:module";

const PIPE_STDIO = true;

const require = createRequire(import.meta.url);

const COMMON_BACKEND_ENV = {
  AI_PROVIDER: "openrouter",
  AI_KEY: process.env.AI_KEY!,
  MEILISEARCH_URL: "http://localhost:7707",
  APP_STAGE: "local-dev",
  MEILISEARCH_MASTER_KEY: "masterKey",
  POSTHOG_API_TOKEN: process.env.POSTHOG_API_TOKEN!,
  STRIPE_SECRET_KEY_V2: process.env.STRIPE_SECRET_KEY_V2!,
  STRIPE_WEBHOOK_SECRET_V2: process.env.STRIPE_WEBHOOK_SECRET_V2!,
  AXIOM_TOKEN: process.env.AXIOM_TOKEN!,
  AXIOM_DATASET: "dev-reintersect-backend",
  SENTRY_DSN: process.env.SENTRY_DSN!,
  SENTRY_ORG: process.env.SENTRY_ORG!,
  SENTRY_PROJECT_ID: process.env.SENTRY_PROJECT_ID!,
  CLOUDFRONT_KEYPAIR_ID: process.env.CLOUDFRONT_KEYPAIR_ID!,
  CLOUDFRONT_PRIVATE_KEY_BASE64_ENCODED: process.env.CLOUDFRONT_PRIVATE_KEY_BASE64_ENCODED!,
  CLOUDFRONT_PUBLIC_KEY_BASE64_ENCODED: process.env.CLOUDFRONT_PUBLIC_KEY_BASE64_ENCODED!,
  APOLLO_BUCKET_NAME: "apollo",
  APHRODITE_BUCKET_NAME: "aphrodite",
  RESEND_API_KEY: process.env.RESEND_API_KEY!,
  FEATUREBASE_JWT_SECRET: process.env.FEATUREBASE_JWT_SECRET!,
  FEATUREBASE_USER_HASH_KEY: process.env.FEATUREBASE_USER_HASH_KEY!,
};

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  globalSetup: process.env.KNIP_RUNNING ? undefined : require.resolve("./e2e/setup/global.setup"),
  globalTeardown: process.env.KNIP_RUNNING
    ? undefined
    : require.resolve("./e2e/setup/global.teardown"),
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
      url: "http://localhost:5177/",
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
      url: "http://localhost:3007/healthz",
      stdout: PIPE_STDIO ? "pipe" : "ignore",
      stderr: PIPE_STDIO ? "pipe" : "ignore",
      gracefulShutdown: {
        signal: "SIGTERM",
        timeout: 10000,
      },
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
      url: "http://localhost:3008/healthz",
      stdout: PIPE_STDIO ? "pipe" : "ignore",
      stderr: PIPE_STDIO ? "pipe" : "ignore",
      gracefulShutdown: {
        signal: "SIGTERM",
        timeout: 10000,
      },
      env: {
        IN_PLAYWRIGHT: "true",
        ...COMMON_BACKEND_ENV,
        REINTERSECT_WORKER: "1",
      },
    },
  ],
});
