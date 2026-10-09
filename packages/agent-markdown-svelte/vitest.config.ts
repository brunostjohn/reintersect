import { copyVitePlugin } from "@reintersect/copy/vite";
import { sveltekit } from "@sveltejs/kit/vite";
import { svelteTesting } from "@testing-library/svelte/vite";
import { defineConfig } from "vitest/config";

const isCI = !!process.env.GITHUB_ACTIONS;

export default defineConfig({
  plugins: [sveltekit(), copyVitePlugin(), svelteTesting()],
  resolve: { conditions: ["browser"] },
  test: {
    watch: false,
    clearMocks: true,
    testTimeout: 30_000,
    hookTimeout: 30_000,
    reporters: isCI ? ["default", "junit"] : ["default"],
    outputFile: isCI ? { junit: "../../test-results/agent-markdown-svelte.xml" } : undefined,
    environment: "jsdom",
    include: ["src/**/*.test.ts"],
    setupFiles: ["./vitest-setup-client.ts"],
    server: { deps: { inline: true } },
  },
});
