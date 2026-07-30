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
      pollInterval: 10 * 1000,
    },
    typescript: {
      config: (c) => {
        c.extends = ["../../../tsconfig.json", "@reintersect/typescript-config/base.json"];

        c.compilerOptions.disableSizeLimit = true;

        c.compilerOptions.types = [];

        c.compilerOptions.composite = true;

        c.compilerOptions.declaration = true;

        c.compilerOptions.declarationMap = true;

        c.compilerOptions.noEmit = false;

        c.compilerOptions.emitDeclarationOnly = true;

        c.compilerOptions.plugins = [
          {
            name: "@effect/language-service",
          },
          {
            name: "typescript-svelte-plugin",
          },
        ];

        c.references = [
          {
            path: "../../../config/tailwind-config",
          },
          {
            path: "../../../packages/database",
          },
          {
            path: "../../../packages/effect-atom-svelte",
          },
          {
            path: "../../../packages/frecency",
          },
          {
            path: "../../../packages/facehash",
          },
          {
            path: "../../../packages/rivetkit-svelte",
          },
          {
            path: "../../../packages/ui",
          },
          {
            path: "../../../packages/effect",
          },
          {
            path: "../../../packages/zero",
          },
          {
            path: "../../../packages/zero-svelte",
          },
          {
            path: "../../../apps/backend",
          },
          {
            path: "../../../apps/desktop",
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

        // e2e is checked by e2e/tsconfig.json (typecheck:e2e), not the app program.
        c.include = [...c.include, "../scripts/generateEmojiColourMaps.ts"];
      },
    },
  },
};

export default config;
