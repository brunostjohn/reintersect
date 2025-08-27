import { sveltekit } from "@sveltejs/kit/vite";
import { enhancedImages } from "@sveltejs/enhanced-img";
import { defineConfig } from "vitest/config";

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
  plugins: [enhancedImages(), sveltekit()],
  optimizeDeps: {
    include: ["@reintersect/ui"],
  },
});
