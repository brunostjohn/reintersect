import { sentryVitePlugin } from "@sentry/vite-plugin";
import { defineConfig } from "vite";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig({
  build: {
    sourcemap: true,
    lib: {
      entry: ["src/index.ts", "src/preload.ts"],
      formats: ["cjs"],
      fileName: (format, entryname) => `${entryname}.${format === "cjs" ? "js" : "mjs"}`,
    },
  },
  plugins: [
    process.env.APP_RELEASE_TYPE === "prod"
      ? [
          sentryVitePlugin({
            org: "reintersect",
            project: "desktop",
            authToken: process.env.SENTRY_AUTH_TOKEN,
            telemetry: false,
          }),
          tsconfigPaths(),
        ]
      : [tsconfigPaths()],
  ],
  define: {
    "import.meta.env.APP_RELEASE_TYPE": `"${process.env.APP_BUCKET}"`,
  },
});
