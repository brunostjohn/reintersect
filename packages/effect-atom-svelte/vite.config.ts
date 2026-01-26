import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig } from "vitest/config";
import { svelteTesting } from "@testing-library/svelte/vite";

export default defineConfig({
  test: {
    environment: "jsdom",
    watch: false,
    include: ["src/**/*.test.ts", "src/**/*.svelte.test.ts"],
  },
  plugins: [sveltekit(), svelteTesting()],
  resolve: process.env.VITEST
    ? {
        conditions: ["browser"],
      }
    : undefined,
  build: {
    sourcemap: true,
  },
});
