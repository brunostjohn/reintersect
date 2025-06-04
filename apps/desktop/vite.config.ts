import { defineConfig } from "vite";
import { sentryVitePlugin } from "@sentry/vite-plugin";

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
            project: "backend",
            authToken: process.env.SENTRY_AUTH_TOKEN,
          }),
        ]
      : [],
  ],
});
