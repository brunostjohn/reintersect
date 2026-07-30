import { partytownVite } from "@qwik.dev/partytown/utils";
import { enhancedImages } from "@sveltejs/enhanced-img";
import { sveltekit } from "@sveltejs/kit/vite";
import bannerPlugin from "vite-plugin-banner";
import { defineConfig } from "vitest/config";

const isCI = !!process.env.GITHUB_ACTIONS;
const banner = "Made with love in Dublin and SF by Reintersect.";

export default defineConfig({
  test: {
    environment: "jsdom",
    watch: false,
    include: ["src/**/*.test.ts"],
    reporters: isCI ? ["default", "junit"] : ["default"],
    outputFile: isCI ? { junit: "../../test-results/landing.xml" } : undefined,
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
  server: {
    port: 5174,
  },
  build: {
    sourcemap: true,
    rollupOptions: {
      external: ["bun", "bun:*"],
    },
  },
  plugins: [enhancedImages(), sveltekit(), partytownVite(), bannerPlugin(banner)],
  optimizeDeps: {
    include: ["@reintersect/ui"],
  },
  ssr: {
    // react-email (reached through @reintersect/emails source) imports
    // tailwindcss v4's `compile`. Externalized, the bare import would resolve
    // to landing's own tailwind v3 at runtime; bundling keeps the resolution
    // anchored to react-email's dependency context.
    noExternal: ["tailwindcss"],
  },
});
