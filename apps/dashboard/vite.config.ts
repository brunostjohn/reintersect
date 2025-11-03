import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig } from "vitest/config";
import { sentrySvelteKit } from "@sentry/sveltekit";
import { execSync } from "child_process";
import devtoolsJson from "vite-plugin-devtools-json";
import { generateEmojiColourMaps } from "./scripts/generateEmojiColourMaps";
import { existsSync } from "fs";
import { join } from "path";
import bannerPlugin from "vite-plugin-banner";

const commitHash =
  process.env.CF_PAGES === "1"
    ? execSync("git rev-parse --short HEAD").toString().replace("\n", "")
    : "";

const initTasks = async () => {
  if (!existsSync(join(__dirname, "scripts", "emojiMaps.json"))) {
    await generateEmojiColourMaps();
  }
};

initTasks();

const banner = `Made with love in Dublin and SF by Reintersect.`;

export default defineConfig({
  test: {
    environment: "jsdom",
    watch: false,
    include: ["src/**/*.test.ts"],
    setupFiles: ["./setup.test.ts"],
  },
  resolve: process.env.VITEST
    ? {
        conditions: ["browser"],
        dedupe: ["@rocicorp/zero"],
      }
    : {
        dedupe: ["@rocicorp/zero"],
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
  plugins: [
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
  },
});
