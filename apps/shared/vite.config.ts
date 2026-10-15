import { copyVitePlugin } from "@reintersect/copy/vite";
import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig } from "vitest/config";

const isCI = !!process.env.GITHUB_ACTIONS;

export default defineConfig({
  define: {
    "import.meta.env.APP_DEPLOYMENT_ENV": JSON.stringify(process.env.APP_DEPLOYMENT_ENV ?? ""),
    "import.meta.env.STACK_DASHBOARD_URL": JSON.stringify(process.env.STACK_DASHBOARD_URL ?? ""),
  },
  server: {
    proxy: {
      "/__api": {
        target: `http://127.0.0.1:${process.env.STACK_BACKEND_PORT ?? 3000}`,
        changeOrigin: true,
        ws: true,
        rewrite: (path) => path.replace(/^\/__api/u, ""),
      },
    },
    port: Number(process.env.STACK_SHARED_PORT ?? 5178),
    strictPort: true,
  },
  test: {
    environment: "node",
    watch: false,
    server: {
      deps: {
        inline: [
          "@effect/vitest",
          "bits-ui",
          "blobatar",
          "formsnap",
          "katex",
          "paneforge",
          "photoswipe",
          "svelte-easy-crop",
          "svelte-portal",
          "svelte-sonner",
          "sveltekit-superforms",
          "vaul-svelte",
        ],
      },
    },
    testTimeout: 30_000,
    include: ["src/**/*.test.ts"],
    reporters: isCI ? ["default", "junit"] : ["default"],
    outputFile: isCI ? { junit: "test-reports/junit.xml" } : undefined,
  },
  build: {
    sourcemap: false,
  },
  plugins: [sveltekit(), copyVitePlugin()],
  optimizeDeps: {
    exclude: ["@reintersect/copy", "@reintersect/ui"],
  },
  ssr: {
    noExternal: ["@lucide/svelte", /^@reintersect\//, /^@tiptap\//],
  },
});
