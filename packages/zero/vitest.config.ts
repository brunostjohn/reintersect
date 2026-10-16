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
    server: { deps: { inline: ["@effect/vitest"] } },
    pool: "forks",
    maxWorkers,
    isolate: false,
    watch: false,

    globalSetup: "./src/__test__/dbSetup.ts",

    testTimeout: isCI ? 60_000 : 15_000,
    hookTimeout: 10_000,

    include: ["src/**/*.{test,spec}.{js,ts,jsx,tsx}"],
    exclude: ["node_modules", "dist", "build", ".turbo"],

    environment: "node",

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
