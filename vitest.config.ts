import { defineConfig } from "vitest/config";

const isCI = !!process.env.GITHUB_ACTIONS;

export default defineConfig({
  test: {
    projects: [
      "apps/backend",
      "apps/background-jobs",
      "apps/dashboard",
      "apps/desktop",
      "apps/landing",
      "packages/drizzle-prisma-generator",
      "packages/effect",
      "packages/effect-atom-svelte",
      "packages/rivetkit-effect",
      "packages/rivetkit-svelte",
      "packages/tiptap",
      "packages/ui",
    ],
    reporters: isCI ? ["default", "junit"] : ["default"],
    outputFile: isCI ? { junit: "./test-results/results.xml" } : undefined,
    coverage: {
      enabled: isCI && !!process.env.CI_USE_COVERAGE,
      provider: "v8",
      reporter: ["json"],
      reportsDirectory: "./coverage",
      reportOnFailure: true,
    },
  },
});
