import { copyVitePlugin } from "@reintersect/copy/vite";
import { enhancedImages } from "@sveltejs/enhanced-img";
import { sveltekit } from "@sveltejs/kit/vite";
import lucideSprite from "vite-plugin-lucide-sprite";
import { defineConfig } from "vitest/config";

const isCI = !!process.env.GITHUB_ACTIONS;
const banner = "Made with love in Dublin and SF by Reintersect.";
const bannerPlugin = {
  name: "reintersect-banner",
  apply: "build" as const,
  banner: `/*! ${banner} */`,
};

export default defineConfig({
  test: {
    environment: "jsdom",
    watch: false,
    include: ["src/**/*.test.ts"],
    reporters: isCI ? ["default", "junit"] : ["default"],
    outputFile: isCI ? { junit: "test-reports/junit.xml" } : undefined,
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
    port: Number(process.env.STACK_LANDING_PORT ?? 5174),
    strictPort: true,
  },
  build: {
    sourcemap: false,
  },
  plugins: [
    lucideSprite({ icon_component_path: "src/lib/components/Icon.svelte" }),
    enhancedImages(),
    sveltekit(),
    copyVitePlugin(),
    bannerPlugin,
  ],
  optimizeDeps: {
    exclude: ["@reintersect/copy", "@reintersect/ui"],
  },
  ssr: {
    noExternal: [
      "@lucide/svelte",
      "@blobatar/svelte",
      "bits-ui",
      "svelte-toolbelt",
      "runed",
      /^@reintersect\//,
    ],
  },
});
