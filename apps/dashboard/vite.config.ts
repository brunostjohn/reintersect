import { execSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { sentrySvelteKit } from "@sentry/sveltekit";
import { sveltekit } from "@sveltejs/kit/vite";
import { svelteTesting } from "@testing-library/svelte/vite";
import bannerPlugin from "vite-plugin-banner";
import devtoolsJson from "vite-plugin-devtools-json";
import { defineConfig } from "vitest/config";
import { generateEmojiColourMaps } from "./scripts/generateEmojiColourMaps";

const commitHash = process.env.VERCEL
  ? execSync("git rev-parse --short HEAD").toString().replace("\n", "")
  : "";

const initTasks = async () => {
  if (!existsSync(join(__dirname, "scripts", "emojiMaps.json"))) {
    await generateEmojiColourMaps();
  }
};

initTasks();

const banner = "Made with love in Dublin and SF by Reintersect.";

export default defineConfig({
  test: {
    environment: "jsdom",
    watch: false,
    coverage: {
      provider: "v8",
      include: ["src/**/*.{svelte,js,ts}"],
    },
    projects: [
      {
        extends: true,
        plugins: [svelteTesting()],
        test: {
          name: "client",
          environment: "jsdom",
          clearMocks: true,
          include: ["src/**/*.svelte.{test,spec}.{js,ts}"],
          setupFiles: ["./vitest-setup-client.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "server",
          environment: "node",
          include: ["src/**/*.{test,spec}.{js,ts}"],
          exclude: ["src/**/*.svelte.{test,spec}.{js,ts}"],
        },
      },
    ],
  },
  resolve: {
    // dedupe: ["@rocicorp/zero"],
    alias: {
      "@": resolve(__dirname, "../backend/src"),
    },
  },
  server: {
    port: 5173,
    fs: {
      allow: [join(__dirname, "scripts")],
    },
  },
  build: {
    sourcemap: true,
  },
  plugins: process.env.VITEST
    ? [sveltekit()]
    : [
        sentrySvelteKit({
          sourceMapsUploadOptions: {
            project: "dashboard",
            org: "reintersect",
            telemetry: false,
            authToken: process.env.SENTRY_AUTH_TOKEN,
            release: { name: commitHash, inject: true },
            sourcemaps: {
              filesToDeleteAfterUpload: ["./.svelte-kit/**/*.map", "./build/**/*.map"],
            },
          },
          autoInstrument: false,
        }),
        sveltekit(),
        devtoolsJson(),
        bannerPlugin(banner),
      ],
  optimizeDeps: {
    include: ["@reintersect/ui"],
  },
  define: {
    "import.meta.env.VITE_APP_VERSION": JSON.stringify(commitHash),
    "import.meta.env.VITEST": process.env.VITEST ? "true" : "false",
    "import.meta.env.APP_DEPLOYMENT_ENV": `"${process.env.APP_DEPLOYMENT_ENV ?? "undeployed"}"`,
    "import.meta.env.VITE_PLAYWRIGHT": process.env.VITE_PLAYWRIGHT ? "true" : "false",
  },
});
