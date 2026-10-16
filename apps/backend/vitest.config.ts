import { cpus } from "node:os";
import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

const isCI = !!process.env.GITHUB_ACTIONS;
const maxWorkers = isCI ? Math.max(1, cpus().length - 1) : "40%";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    alias: {
      "@": resolve(__dirname, "src"),
    },
  },
  test: {
    pool: "forks",
    maxWorkers,
    isolate: true,
    watch: false,

    globalSetup: [
      resolve(__dirname, "../../packages/zero/src/__test__/dbSetup.ts"),
      resolve(__dirname, "../../packages/effect/src/testFixtures/redis/globalSetup.ts"),
    ],

    // Add the types file to be loaded automatically
    typecheck: {
      include: ["**/*.{test,spec}.{js,ts,jsx,tsx}"],
    },

    testTimeout: isCI ? 60_000 : 15_000,
    hookTimeout: 120_000,

    include: ["src/**/*.{test,spec}.{js,ts,jsx,tsx}", "scripts/**/*.{test,spec}.{js,ts}"],
    exclude: [
      "node_modules",
      "dist",
      "build",
      ".sst",
      ".swc",
      ".turbo",
      ".workflows",
      ".workflow-data",
    ],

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
