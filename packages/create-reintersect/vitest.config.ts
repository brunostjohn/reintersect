import { defineConfig } from "vitest/config";
import { BUILD_DEFINES } from "./buildConstants.ts";

const isCI = !!process.env.GITHUB_ACTIONS;

export default defineConfig({
  define: BUILD_DEFINES,
  test: {
    server: { deps: { inline: ["@effect/vitest"] } },
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}"],
    reporters: isCI ? ["default", "junit"] : ["default"],
    outputFile: isCI ? { junit: "test-reports/junit.xml" } : undefined,
  },
});
