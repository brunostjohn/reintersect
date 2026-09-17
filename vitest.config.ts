import path from "node:path";
import { fileURLToPath } from "node:url";
import { storybookTest } from "@storybook/addon-vitest/vitest-plugin";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

const dirname =
  typeof __dirname !== "undefined" ? __dirname : path.dirname(fileURLToPath(import.meta.url));

// More info at: https://storybook.js.org/docs/next/writing-tests/integrations/vitest-addon
const isCI = !!process.env.GITHUB_ACTIONS;
export default defineConfig({
  test: {
    projects: [
      "apps/backend",
      "apps/background-jobs",
      "apps/dashboard",
      "apps/desktop",
      "apps/landing",
      "packages/agent-memory",
      "packages/drizzle-prisma-generator",
      "packages/effect",
      "packages/effect-atom-svelte",
      "packages/rivetkit-effect",
      "packages/rivetkit-svelte",
      "packages/tiptap",
      "packages/ui",
      "packages/zero",
      {
        extends: true,
        plugins: [
          // The plugin will run tests for the stories defined in your Storybook config
          // See options at: https://storybook.js.org/docs/next/writing-tests/integrations/vitest-addon#storybooktest
          storybookTest({
            configDir: path.join(dirname, ".storybook"),
          }),
        ],
        test: {
          name: "storybook",
          browser: {
            enabled: true,
            headless: true,
            provider: playwright({}),
            instances: [
              {
                browser: "chromium",
              },
            ],
          },
        },
      },
    ],
    reporters: isCI ? ["default", "junit"] : ["default"],
    outputFile: isCI
      ? {
          junit: "./test-results/results.xml",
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
