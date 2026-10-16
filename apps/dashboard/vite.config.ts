import type { Plugin } from "vite";
import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { partytownVite } from "@qwik.dev/partytown/utils";
import pwa from "@reintersect/copy/messages/en/pwa.json" with { type: "json" };
import { copyVitePlugin } from "@reintersect/copy/vite";
import { sentrySvelteKit } from "@sentry/sveltekit";
import { sveltekit } from "@sveltejs/kit/vite";
import { svelteTesting } from "@testing-library/svelte/vite";
import { SvelteKitPWA } from "@vite-pwa/sveltekit";
import devtoolsJson from "vite-plugin-devtools-json";
import { qrcode } from "vite-plugin-qrcode";
import { defineConfig } from "vitest/config";

const isCI = !!process.env.GITHUB_ACTIONS;
const LOCAL_MAX_WORKERS = "40%";
const isPwaDevEnabled = process.env.PWA_DEV === "true";
const isPwaPreview = process.env.PWA_PREVIEW === "true";

const commitHash = process.env.VERCEL
  ? execSync("git rev-parse --short HEAD").toString().replace("\n", "")
  : "";

const EMOJI_COLOUR_MAPS_PATH = join(
  __dirname,
  "..",
  "..",
  "packages",
  "effect",
  "src",
  "emojiColours",
  "emojiMaps.json",
);

if (!existsSync(EMOJI_COLOUR_MAPS_PATH)) {
  execSync(
    `bun -e 'import("./scripts/generateEmojiColourMaps.ts").then((m) => m.generateEmojiColourMaps())'`,
    { cwd: __dirname, stdio: "inherit" },
  );
}

const banner = "Made with love in Dublin and SF by Reintersect.";
const bannerPlugin = {
  name: "reintersect-banner",
  apply: "build" as const,
  banner: `/*! ${banner} */`,
};

const GENERATED_EMOJI_PATHS = new Set(
  ["components/emojiPicker/emojiData.json", "emojiPickerIndex.json"].map((path) =>
    resolve(__dirname, "../../packages/ui/src/lib", path),
  ),
);

const generatedEmojiMapsPlugin = {
  name: "reintersect-generated-emoji-maps",
  apply: "serve",
  configureServer(server) {
    server.middlewares.use(async (request, response, next) => {
      if (!["GET", "HEAD"].includes(request.method ?? "")) return next();

      try {
        const url = new URL(request.url ?? "/", "http://vite.local");
        const file = decodeURI(url.pathname).replace(/^\/@fs/u, "");

        if (!(url.searchParams.has("import") && GENERATED_EMOJI_PATHS.has(file))) return next();

        url.searchParams.delete("import");

        const result = await server.transformRequest(`${url.pathname}${url.search}`);

        if (!result) return next();

        const etag = `"generated-${createHash("sha256").update(result.code).digest("hex")}"`;

        response.setHeader("Content-Type", "text/javascript");
        response.setHeader("Cache-Control", "no-cache");
        response.setHeader("ETag", etag);
        response.statusCode = request.headers["if-none-match"] === etag ? 304 : 200;
        response.end(result.code);
      } catch (error) {
        next(error);
      }
    });
  },
} satisfies Plugin;

export default defineConfig({
  test: {
    environment: "jsdom",
    watch: false,
    // These suites run in ~0.4s alone but ~4.4s when the whole workspace's
    // test tasks run concurrently in CI, against a 5s default. FeatureBase in
    // particular sat close enough to the line to fail intermittently.
    testTimeout: 30_000,
    hookTimeout: 30_000,
    maxWorkers: isCI ? undefined : LOCAL_MAX_WORKERS,
    reporters: isCI ? ["default", "junit"] : ["default"],
    outputFile: isCI ? { junit: "test-reports/junit.xml" } : undefined,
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
          server: { deps: { inline: ["@effect/vitest"] } },
          environment: "node",
          include: ["src/**/*.{test,spec}.{js,ts}"],
          exclude: ["src/**/*.svelte.{test,spec}.{js,ts}"],
        },
      },
      {
        extends: true,
        test: {
          name: "fake-slack",
          environment: "node",
          include: ["e2e/fakeSlack/*.vitest.ts", "e2e/fakeDiscord/*.vitest.ts"],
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
    proxy: process.env.STACK_BACKEND_PORT
      ? {
          "/__api": {
            target: `http://127.0.0.1:${process.env.STACK_BACKEND_PORT}`,
            changeOrigin: true,
            ws: true,
            rewrite: (path) => path.replace(/^\/__api/u, ""),
          },
          "/__zero": {
            target: `http://127.0.0.1:${process.env.STACK_ZERO_PORT}`,
            changeOrigin: true,
            ws: true,
            rewrite: (path) => path.replace(/^\/__zero/u, ""),
          },
          "/__search": {
            target: `http://127.0.0.1:${process.env.STACK_MEILISEARCH_PORT}`,
            changeOrigin: true,
            rewrite: (path) => path.replace(/^\/__search/u, ""),
          },
        }
      : undefined,
    port: Number(process.env.STACK_DASHBOARD_PORT ?? 5173),
    strictPort: true,
    fs: {
      allow: [join(__dirname, "scripts")],
    },
  },
  build: {
    sourcemap: true,
  },
  plugins: process.env.VITEST
    ? [sveltekit(), copyVitePlugin(), generatedEmojiMapsPlugin, partytownVite({})]
    : [
        sentrySvelteKit({
          autoUploadSourceMaps: commitHash.length > 0,
          sourceMapsUploadOptions: {
            project: "dashboard",
            org: "reintersect",
            telemetry: false,
            authToken: process.env.SENTRY_AUTH_TOKEN,
            release: { name: commitHash, inject: true },
            sourcemaps: isPwaPreview
              ? { disable: true }
              : {
                  filesToDeleteAfterUpload: ["./.svelte-kit/**/*.map", "./build/**/*.map"],
                },
          },
          autoInstrument: false,
        }),
        sveltekit(),
        copyVitePlugin(),
        generatedEmojiMapsPlugin,
        SvelteKitPWA({
          strategies: "injectManifest",
          scope: "/",
          base: "/",
          injectRegister: false,
          srcDir: "src",
          registerType: "prompt",
          injectManifest: {
            injectionPoint: undefined,
          },
          devOptions: {
            enabled: isPwaDevEnabled,
            suppressWarnings: false,
            type: "module",
          },
          filename: "service-worker.js",
          kit: {
            includeVersionFile: false,
            spa: {
              fallbackMapping: "/",
            },
            adapterFallback: "index.html",
          },
          manifest: {
            short_name: pwa.pwa_short_name,
            name: pwa.pwa_name,
            start_url: "/",
            scope: "/",
            description: pwa.pwa_description,
            display: "standalone",
            theme_color: "#9068F7",
            // Static per manifest spec, so it cannot follow the theme. Brand purple reads
            // as intentional on a light or dark launch; #09090b flashed dark before a
            // light app.
            background_color: "#9068F7",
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
            shortcuts: [
              {
                name: pwa.pwa_shortcut_unread_name,
                short_name: pwa.pwa_shortcut_unread_name,
                description: pwa.pwa_shortcut_unread_description,
                url: "/?unread=true",
                icons: [
                  {
                    src: "shortcut-unread-192x192.png",
                    sizes: "192x192",
                    type: "image/png",
                  },
                ],
              },
              {
                name: pwa.pwa_shortcut_search_name,
                short_name: pwa.pwa_shortcut_search_name,
                description: pwa.pwa_shortcut_search_description,
                url: "/?search=",
                icons: [
                  {
                    src: "shortcut-search-192x192.png",
                    sizes: "192x192",
                    type: "image/png",
                  },
                ],
              },
            ],
          },
        }),
        partytownVite({}),
        devtoolsJson(),
        qrcode(),
        bannerPlugin,
      ],
  optimizeDeps: {
    entries: [
      "../../packages/{recap-svelte,agent-markdown-svelte,passport-svelte,zero,zero-svelte,zero-virtual-list,virtual-svelte}/src/index.ts",
      "../../packages/connect-svelte/src/leaves/*.ts",
      "../../packages/ui/src/lib/index.ts",
      "../../packages/ui/src/lib/components/emojiPicker/index.ts",
      "../../packages/ui/src/lib/components/ui/**/index.ts",
      "../../packages/tiptap/src/{index.ts,isomorphic/index.ts,isomorphic/codeBlock/index.ts,utils/browser.ts}",
      "../../packages/tiptap/src/isomorphic/emojiExtension.ts",
      "../../packages/tiptap-svelte/src/svelte/index.ts",
    ],
    exclude: [
      "@reintersect/copy",
      "@reintersect/recap-svelte",
      "@reintersect/connect-svelte",
      "@reintersect/agent-markdown-svelte",
      "@reintersect/passport-svelte",
      "@reintersect/ui",
      "@reintersect/tiptap",
      "@reintersect/tiptap-svelte",
      "@reintersect/zero",
      "@reintersect/zero-svelte",
      "@reintersect/zero-virtual-list",
      "@reintersect/virtual-svelte",
    ],
  },
  define: {
    "import.meta.env.VITE_APP_VERSION": JSON.stringify(commitHash),
    "import.meta.env.VITEST": process.env.VITEST ? "true" : "false",
    "import.meta.env.APP_DEPLOYMENT_ENV": `"${process.env.APP_DEPLOYMENT_ENV ?? "undeployed"}"`,
    "import.meta.env.VITE_PLAYWRIGHT": process.env.VITE_PLAYWRIGHT === "true" ? "true" : "false",
    "process.env.NODE_ENV":
      process.env.NODE_ENV === "production" ? '"production"' : '"development"',
  },
});
