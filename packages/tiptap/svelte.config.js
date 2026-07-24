import adapter from "@sveltejs/adapter-static";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";

/** @type {import('@sveltejs/kit').Config} */
const config = {
  // Consult https://svelte.dev/docs/kit/integrations
  // for more information about preprocessors
  preprocess: vitePreprocess(),

  compilerOptions: {
    sourcemap: true,
  },

  vitePlugin: {
    inspector: true,
  },

  kit: {
    alias: {
      "@": "./src",
    },
    adapter: adapter(),

    typescript: {
      config: (c) => {
        c.extends = ["../../../tsconfig.json", "@reintersect/typescript-config/base.json"];

        c.compilerOptions.types = [];

        c.compilerOptions.composite = true;

        c.compilerOptions.declaration = true;

        c.compilerOptions.declarationMap = true;

        c.compilerOptions.noEmit = false;

        c.compilerOptions.emitDeclarationOnly = true;

        c.references = [
          {
            path: "../../../config/tailwind-config",
          },
          {
            path: "../../frecency",
          },
        ];

        c.exclude = [
          ...c.exclude,
          "../node_modules",
          "../dist",
          "../.turbo",
          "../build",
          "../dist-extensions",
          "../vite.config.ts",
        ];
      },
    },
  },
};

export default config;
