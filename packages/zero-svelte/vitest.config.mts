import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vitest/config";

const isCI = !!process.env.GITHUB_ACTIONS;

export default defineConfig({
  plugins: [svelte()],
  resolve: {
    // Resolve svelte's client (browser) runtime in jsdom, mirroring how the
    // dashboard runs these tests via @testing-library/svelte's svelteTesting().
    conditions: ["browser"],
  },
  test: {
    environment: "jsdom",
    watch: false,
    clearMocks: true,
    reporters: isCI ? ["default", "junit"] : ["default"],
    outputFile: isCI ? { junit: "../../test-results/zero.xml" } : undefined,
    include: ["src/**/*.{test,spec}.{js,ts}"],
  },
});
