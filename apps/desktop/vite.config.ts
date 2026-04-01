import { sentryVitePlugin } from "@sentry/vite-plugin";
import { defineConfig } from "vitest/config";

const isCI = !!process.env.GITHUB_ACTIONS;

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    include: ["src/**/*.{test,spec}.{js,ts}"],
    passWithNoTests: true,
    reporters: isCI ? ["default", "junit"] : ["default"],
    outputFile: isCI ? { junit: "../../test-results/desktop.xml" } : undefined,
    coverage: {
      enabled: isCI && !!process.env.CI_USE_COVERAGE,
      provider: "v8",
      reporter: ["json"],
      reportsDirectory: "./coverage",
    },
  },
  build: {
    sourcemap: true,
    lib: {
      entry: ["src/index.ts", "src/preload.ts"],
      formats: ["cjs"],
      fileName: (format, entryname) => `${entryname}.${format === "cjs" ? "js" : "mjs"}`,
    },
  },
  plugins:
    process.env.APP_RELEASE_TYPE === "prod"
      ? [
          sentryVitePlugin({
            org: "reintersect",
            project: "desktop",
            authToken: process.env.SENTRY_AUTH_TOKEN,
            telemetry: false,
          }),
        ]
      : [],
  define: {
    "import.meta.env.APP_RELEASE_TYPE": `"${process.env.APP_BUCKET}"`,
  },
});
