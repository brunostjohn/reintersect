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
  test: {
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
    projects: [
      {
        extends: true,
        resolve: { conditions: ["browser"] },
        test: {
          include: ["src/**/*.test.{ts,tsx}"],
          exclude: ["src/**/*.server.test.ts"],
          setupFiles: [
            "./src/testSetup/matchMediaMock.ts",
            "./src/testSetup/videoPlayerMock.ts",
            "./src/testSetup/overlayLeavesMock.ts",
          ],
          server: { deps: { inline: ["photoswipe", "bits-ui", "blobatar", "vaul-svelte"] } },
        },
      },
      {
        extends: true,
        test: {
          name: "server",
          environment: "node",
          include: ["src/**/*.server.test.ts"],
          server: { deps: { inline: true } },
        },
      },
      ...(withStorybook
        ? [
            {
              extends: true,
              resolve: { conditions: ["browser"] },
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
