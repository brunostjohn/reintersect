import adapterVercel from "@sveltejs/adapter-vercel";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";

/** @type {import('@sveltejs/kit').Config} */
const config = {
  preprocess: vitePreprocess(),

  compilerOptions: {
    sourcemap: true,
  },

  kit: {
    adapter: adapterVercel({
      regions: ["sfo1", "dub1"],
      runtime: "nodejs24.x",
    }),

    typescript: {
      config: (typescriptConfig) => {
        typescriptConfig.extends = [
          "../../../tsconfig.json",
          "@reintersect/typescript-config/base.json",
        ];
        typescriptConfig.compilerOptions.types = [];
        typescriptConfig.exclude = [
          ...typescriptConfig.exclude,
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
