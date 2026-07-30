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
    adapter: adapter(),

    typescript: {
      config: (c) => {
        c.extends = ["../../../tsconfig.json", "@reintersect/typescript-config/base.json"];

        c.compilerOptions.types = [];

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
