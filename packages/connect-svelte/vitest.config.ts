import { copyVitePlugin } from "@reintersect/copy/vite";
import { sveltekit } from "@sveltejs/kit/vite";
import { svelteTesting } from "@testing-library/svelte/vite";
import { defineConfig } from "vitest/config";

const isCI = !!process.env.GITHUB_ACTIONS;

const HYDRATION_INLINE = /^(?!.*\/node_modules\/(?:vite|@sveltejs\/kit)\/)/u;

export default defineConfig({
  plugins: [sveltekit(), copyVitePlugin()],
  test: {
    watch: false,
    clearMocks: true,
    testTimeout: 30_000,
    hookTimeout: 30_000,
    reporters: isCI ? ["default", "junit"] : ["default"],
    outputFile: isCI ? { junit: "../../test-results/connect-svelte.xml" } : undefined,
    projects: [
      {
        extends: true,
        plugins: [svelteTesting()],
        resolve: { conditions: ["browser"] },
        test: {
          name: "client",
          environment: "jsdom",
          include: ["src/**/*.test.ts"],
          exclude: ["src/**/*.server.test.ts", "src/**/*.hydration.test.ts"],
          setupFiles: ["./vitest-setup-client.ts"],
          server: { deps: { inline: true } },
        },
      },
      {
        extends: true,
        resolve: { conditions: ["browser"] },
        test: {
          name: "hydration",
          environment: "jsdom",
          include: ["src/**/*.hydration.test.ts"],
          setupFiles: ["./vitest-setup-client.ts"],
          testTimeout: 120_000,
          hookTimeout: 120_000,
          server: { deps: { inline: [HYDRATION_INLINE] } },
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
    ],
  },
});
