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

        // @reintersect/emails is consumed as raw .tsx source
        c.compilerOptions.jsx = "react-jsx";

        c.include = [...c.include, "../scripts/**/*.ts"];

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
