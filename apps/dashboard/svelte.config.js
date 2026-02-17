import adapterStatic from "@sveltejs/adapter-static";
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
    // adapter: process.env.CF_PAGES ? adapterCloudflare() : adapterStatic({ fallback: "index.html" }),
    adapter: adapterStatic({ fallback: "index.html" }),
    version: {
      pollInterval: 10 * 1000,
    },
  },
};

export default config;
