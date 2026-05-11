import adapterVercel from "@sveltejs/adapter-vercel";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";

/** @type {import('@sveltejs/kit').Config} */
const config = {
  // Consult https://svelte.dev/docs/kit/integrations
  // for more information about preprocessors
  preprocess: vitePreprocess(),

  compilerOptions: {
    experimental: {
      async: true,
    },
    sourcemap: true,
  },

  vitePlugin: {
    inspector: true,
  },

  kit: {
    // adapter-auto only supports some environments, see https://svelte.dev/docs/kit/adapter-auto for a list.
    // If your environment is not supported, or you settled on a specific environment, switch out the adapter.
    // See https://svelte.dev/docs/kit/adapters for more information about adapters.
    adapter: adapterVercel({
      regions: ["sfo1", "dub1"],
      runtime: "nodejs24.x",
    }),

    experimental: {
      remoteFunctions: true,
    },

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
            path: "../../../packages/ui",
          },
          {
            path: "../../../packages/effect",
          },
          {
            path: "../../../packages/database",
          },
          {
            path: "../../../config/tailwind-config",
          },
        ];

        c.exclude = [
          ...c.exclude,
          "../node_modules",
          "../dist",
          "../.turbo",
          "../build",
          "../vite.config.ts",
        ];
      },
    },
  },
};

export default config;
