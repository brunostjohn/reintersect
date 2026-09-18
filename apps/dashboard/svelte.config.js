import adapterStatic from "@sveltejs/adapter-static";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";

/** @type {import('@sveltejs/kit').Config} */
const config = {
  preprocess: vitePreprocess({
    preserve: "partytown",
  }),
  compilerOptions: {
    sourcemap: true,
  },

  vitePlugin: {
    inspector: true,
    dynamicCompileOptions: process.env.VITE_PLAYWRIGHT
      ? ({ compileOptions }) => ({
          ...compileOptions,
          dev: true,
        })
      : undefined,
  },

  kit: {
    alias: { "$storybook/*": "./.storybook/*" },
    adapter: adapterStatic({ fallback: "index.html" }),
    paths: {
      // The SPA/navigation-fallback shell is served for deep routes (service
      // worker NavigationRoute and Vite preview), so assets must resolve
      // absolutely from the origin root regardless of the current URL depth.
      relative: false,
    },
    serviceWorker: {
      register: false,
    },
    version: {
      name: process.env.KIT_VERSION_NAME || undefined,
      pollInterval: 10 * 1000,
    },
    typescript: {
      config: (c) => {
        c.extends = ["../../../tsconfig.json", "@reintersect/typescript-config/base.json"];

        c.compilerOptions.disableSizeLimit = true;

        c.compilerOptions.types = [];

        c.compilerOptions.paths = {
          ...c.compilerOptions.paths,
          "$e2e/*": ["../e2e/*"],
        };

        c.compilerOptions.plugins = [
          {
            name: "@effect/language-service",
          },
          {
            name: "typescript-svelte-plugin",
          },
        ];

        c.exclude = [
          ...c.exclude,
          "../node_modules",
          "../dist",
          "../.turbo",
          "../build",
          "../playwright-report",
          "../vite.config.ts",
        ];

        // e2e files are checked by e2e/tsconfig.json (typecheck:e2e), not the
        // app program; including them here injected 73 Playwright files with
        // conflicting global types into every editor/svelte-check pass.
        c.include = [...c.include, "../scripts/generateEmojiColourMaps.ts"];
      },
    },
  },
};

export default config;
