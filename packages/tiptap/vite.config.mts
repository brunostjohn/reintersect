import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig } from "vitest/config";

const isCI = !!process.env.GITHUB_ACTIONS;

export default defineConfig({
  test: {
    environment: "jsdom",
    watch: false,
    include: ["src/**/*.test.ts"],
    reporters: isCI ? ["default", "junit"] : ["default"],
    outputFile: isCI ? { junit: "../../test-results/ui.xml" } : undefined,
    coverage: {
      enabled: isCI && !!process.env.CI_USE_COVERAGE,
      provider: "v8",
      reporter: ["json"],
      reportsDirectory: "./coverage",
    },
  },
  resolve: process.env.VITEST
    ? {
        conditions: ["browser"],
      }
    : undefined,
  plugins: [sveltekit()],
  build: {
    sourcemap: true,
  },
});
