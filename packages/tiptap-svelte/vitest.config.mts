import path from "node:path";
import { fileURLToPath } from "node:url";
import { copyVitePlugin } from "@reintersect/copy/vite";
import { storybookTest } from "@storybook/addon-vitest/vitest-plugin";
import { sveltekit } from "@sveltejs/kit/vite";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

const dirname =
  typeof __dirname !== "undefined" ? __dirname : path.dirname(fileURLToPath(import.meta.url));

const isCI = !!process.env.GITHUB_ACTIONS;
const withStorybook = !!process.env.STORYBOOK_VITEST;
export default defineConfig({
  plugins: [sveltekit(), copyVitePlugin()],
  resolve: {
    conditions: ["browser"],
  },
  test: {
    reporters: isCI ? ["default", "junit"] : ["default"],
    outputFile: isCI
      ? {
          junit: "../../test-results/tiptap-svelte.xml",
        }
      : undefined,
    coverage: {
      enabled: isCI && !!process.env.CI_USE_COVERAGE,
      provider: "v8",
      reporter: ["json"],
      reportsDirectory: "./coverage",
      reportOnFailure: true,
    },
    projects: [
      {
        extends: true,
        test: {
          include: ["src/**/*.test.{ts,tsx}"],
          setupFiles: ["./src/testSetup/videoPlayerMock.ts"],
          server: { deps: { inline: ["photoswipe", "bits-ui"] } },
        },
      },
      ...(withStorybook
        ? [
            {
              extends: true,
              plugins: [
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
          ]
        : []),
    ],
  },
});
