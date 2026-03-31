import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

const isCI = !!process.env.GITHUB_ACTIONS;

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    alias: {
      "@": resolve(__dirname, "src"),
      "@fixtures": resolve(__dirname, "fixtures"),
    },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    testTimeout: 30_000,
    reporters: isCI ? ["default", "junit"] : ["default"],
    outputFile: isCI ? { junit: "../../test-results/rivetkit-effect.xml" } : undefined,
    coverage: {
      enabled: isCI && !!process.env.CI_USE_COVERAGE,
      provider: "v8",
      reporter: ["json"],
      reportsDirectory: "./coverage",
      reportOnFailure: true,
    },
  },
});
