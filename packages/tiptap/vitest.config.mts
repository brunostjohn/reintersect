import { configDefaults, defineConfig } from "vitest/config";

const isCI = !!process.env.GITHUB_ACTIONS;
export default defineConfig({
  resolve: {
    conditions: ["browser"],
  },
  test: {
    server: { deps: { inline: ["@effect/vitest"] } },
    include: ["src/**/*.test.{ts,tsx}"],
    exclude: [...configDefaults.exclude, "**/*.jest.{test,spec}.{js,jsx,ts,tsx}"],
    reporters: isCI ? ["default", "junit"] : ["default"],
    outputFile: isCI
      ? {
          junit: "test-reports/junit.xml",
        }
      : undefined,
    coverage: {
      enabled: isCI && !!process.env.CI_USE_COVERAGE,
      provider: "v8",
      reporter: ["json"],
      reportsDirectory: "./coverage",
      reportOnFailure: true,
    },
  },
});
