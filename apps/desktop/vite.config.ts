import { defineConfig } from "vite";
import { sentryVitePlugin } from "@sentry/vite-plugin";

export default defineConfig({
  build: {
    sourcemap: true,
    lib: {
      entry: ["src/index.ts", "src/preload.ts"],
      formats: ["cjs", "es"],
      fileName: (format, entryname) => `${entryname}.${format === "cjs" ? "cjs" : "js"}`,
    },
  },
  plugins: [
    sentryVitePlugin({
      org: "reintersect",
      project: "backend",
      authToken: process.env.SENTRY_AUTH_TOKEN,
    }),
  ],
});
