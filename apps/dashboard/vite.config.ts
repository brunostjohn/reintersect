import { execSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { partytownVite } from "@qwik.dev/partytown/utils";
import { sentrySvelteKit } from "@sentry/sveltekit";
import { sveltekit } from "@sveltejs/kit/vite";
import { svelteTesting } from "@testing-library/svelte/vite";
import { SvelteKitPWA } from "@vite-pwa/sveltekit";
import bannerPlugin from "vite-plugin-banner";
import devtoolsJson from "vite-plugin-devtools-json";
import { qrcode } from "vite-plugin-qrcode";
import { defineConfig } from "vitest/config";
import { generateEmojiColourMaps } from "./scripts/generateEmojiColourMaps";

const isCI = !!process.env.GITHUB_ACTIONS;

const commitHash = process.env.VERCEL
  ? execSync("git rev-parse --short HEAD").toString().replace("\n", "")
  : "";

const initTasks = async () => {
  if (!existsSync(join(__dirname, "scripts", "emojiMaps.json"))) {
    await generateEmojiColourMaps();
  }
};

void initTasks();

const banner = "Made with love in Dublin and SF by Reintersect.";

export default defineConfig({
  test: {
    environment: "jsdom",
    watch: false,
    reporters: isCI ? ["default", "junit"] : ["default"],
    outputFile: isCI ? { junit: "../../test-results/dashboard.xml" } : undefined,
    coverage: {
      enabled: isCI && !!process.env.CI_USE_COVERAGE,
      provider: "v8",
      reporter: isCI ? ["json"] : ["text"],
      reportsDirectory: "./coverage",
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
          server: {
            deps: {
              inline: true,
            },
          },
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
    tsconfigPaths: true,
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
    ? [sveltekit(), partytownVite({})]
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
        SvelteKitPWA({
          strategies: "injectManifest",
          scope: "/",
          base: "/",
          srcDir: "src",
          registerType: "prompt",
          injectManifest: {
            globPatterns: ["client/**/*.{js,css,ico,png,svg,webp,woff,woff2}"],
          },
          workbox: {
            globPatterns: ["client/**/*.{js,css,ico,png,svg,webp,woff,woff2}"],
          },
          devOptions: {
            enabled: true,
            type: "module",
            navigateFallback: "/",
          },
          filename: "service-worker.js",
          kit: {
            includeVersionFile: true,
          },
          manifest: {
            short_name: "Reintersect",
            name: "Reintersect",
            start_url: "/",
            scope: "/",
            description: "",
            display: "standalone",
            theme_color: "#9068F7",
            background_color: "#09090b",
            icons: [
              {
                src: "pwa-64x64.png",
                sizes: "64x64",
                type: "image/png",
              },
              {
                src: "pwa-192x192.png",
                sizes: "192x192",
                type: "image/png",
              },
              {
                src: "pwa-512x512.png",
                sizes: "512x512",
                type: "image/png",
                purpose: "any",
              },
              {
                src: "maskable-icon-512x512.png",
                sizes: "512x512",
                type: "image/png",
                purpose: "maskable",
              },
            ],
          },
        }),
        partytownVite({}),
        devtoolsJson(),
        qrcode(),
        bannerPlugin(banner),
      ],
  optimizeDeps: {
    exclude: [
      "@reintersect/ui",
      "@reintersect/tiptap",
      "@reintersect/zero",
      "@reintersect/zero-svelte",
    ],
  },
  define: {
    "import.meta.env.VITE_APP_VERSION": JSON.stringify(commitHash),
    "import.meta.env.VITEST": process.env.VITEST ? "true" : "false",
    "import.meta.env.APP_DEPLOYMENT_ENV": `"${process.env.APP_DEPLOYMENT_ENV ?? "undeployed"}"`,
    "import.meta.env.VITE_PLAYWRIGHT": process.env.VITE_PLAYWRIGHT ? "true" : "false",
    "process.env.NODE_ENV":
      process.env.NODE_ENV === "production" ? '"production"' : '"development"',
  },
});
