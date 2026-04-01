import path from "node:path";
import { defineConfig } from "vitest/config";

const isCI = !!process.env.GITHUB_ACTIONS;

export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    reporters: isCI ? ["default", "junit"] : ["default"],
    outputFile: isCI ? { junit: "../../test-results/drizzle-prisma-generator.xml" } : undefined,
    coverage: {
      enabled: isCI && !!process.env.CI_USE_COVERAGE,
      provider: "v8",
      reporter: isCI ? ["json"] : ["text", "json", "html"],
      reportsDirectory: "./coverage",
      reportOnFailure: true,
      exclude: ["node_modules/**", "dist/**", "**/*.config.ts", "scripts/**"],
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
