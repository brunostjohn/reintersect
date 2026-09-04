import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig } from "vitest/config";

const isCI = !!process.env.GITHUB_ACTIONS;

export default defineConfig({
  server: {
    port: Number(process.env.STACK_MEMO_PORT ?? 5175),
    strictPort: true,
  },
  test: {
    watch: false,
    include: ["src/**/*.test.ts"],
    reporters: isCI ? ["default", "junit"] : ["default"],
    outputFile: isCI ? { junit: "../../test-results/memo.xml" } : undefined,
  },
  build: {
    sourcemap: true,
  },
  plugins: [sveltekit()],
});
