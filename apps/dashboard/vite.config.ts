import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig } from "vite";
import { sentrySvelteKit } from "@sentry/sveltekit";
import { execSync } from "child_process";
import devtoolsJson from "vite-plugin-devtools-json";
import { generateEmojiColourMaps } from "./scripts/generateEmojiColourMaps";
import { existsSync } from "fs";
import { join } from "path";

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

export default defineConfig({
  server: {
    port: 5173,
    fs: {
      allow: [join(__dirname, "scripts")],
    },
  },
  build: {
    sourcemap: true,
  },
  resolve: {
    alias: {
      frecency: "node_modules/frecency/dist/browser",
    },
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
          filesToDeleteAfterUpload: ["./.svelte-kit/**/*.map"],
        },
      },
      autoInstrument: false,
    }),
    sveltekit(),
    devtoolsJson(),
  ],
  optimizeDeps: {
    include: ["@reintersect/ui", "frecency"],
  },
  define: {
    "import.meta.env.VITE_APP_VERSION": JSON.stringify(commitHash),
  },
});
