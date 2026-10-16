import { cpus } from "node:os";
import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

const isCI = !!process.env.GITHUB_ACTIONS;
const LOCAL_MAX_WORKERS = "40%";
const maxWorkers = isCI ? Math.max(1, cpus().length - 1) : LOCAL_MAX_WORKERS;

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    alias: {
      "@": resolve(__dirname, "src"),
    },
  },
  test: {
    globalSetup: [
      resolve(__dirname, "../../packages/zero/src/__test__/dbSetup.ts"),
      resolve(__dirname, "../../packages/effect/src/testFixtures/redis/globalSetup.ts"),
    ],
    hookTimeout: 120_000,
    pool: "forks",
    maxWorkers,
    minWorkers: 1,
    isolate: true,

    // Add the types file to be loaded automatically
    typecheck: {
      include: ["src/**/*.{test,spec}.{js,ts,jsx,tsx}"],
    },

    testTimeout: 15_000,
    include: ["src/**/*.{test,spec}.{js,ts,jsx,tsx}"],

    environment: "node",
    env: { TZ: "UTC" },

    reporters: isCI ? ["default", "junit"] : ["default"],
    outputFile: isCI ? { junit: "test-reports/junit.xml" } : undefined,

    coverage: {
      enabled: isCI && !!process.env.CI_USE_COVERAGE,
      provider: "v8",
      reporter: ["json"],
      reportsDirectory: "./coverage",
      reportOnFailure: true,
    },
  },
  build: {
    sourcemap: true,
  },
});
