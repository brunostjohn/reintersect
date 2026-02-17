import { partytownVite } from "@qwik.dev/partytown/utils";
import { enhancedImages } from "@sveltejs/enhanced-img";
import { sveltekit } from "@sveltejs/kit/vite";
import bannerPlugin from "vite-plugin-banner";
import { defineConfig } from "vitest/config";

const banner = "Made with love in Dublin and SF by Reintersect.";

export default defineConfig({
  test: {
    environment: "jsdom",
    watch: false,
    include: ["src/**/*.test.ts"],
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
    sourcemap: false,
  },
  plugins: [enhancedImages(), sveltekit(), partytownVite(), bannerPlugin(banner)],
  optimizeDeps: {
    include: ["@reintersect/ui"],
  },
});
