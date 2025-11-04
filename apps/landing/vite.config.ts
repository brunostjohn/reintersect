import { sveltekit } from "@sveltejs/kit/vite";
import { enhancedImages } from "@sveltejs/enhanced-img";
import { defineConfig } from "vitest/config";
import bannerPlugin from "vite-plugin-banner";

const banner = `Made with love in Dublin and SF by Reintersect.`;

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
  plugins: [enhancedImages(), sveltekit(), bannerPlugin(banner)],
  optimizeDeps: {
    include: ["@reintersect/ui"],
  },
});
