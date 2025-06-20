import adapterStatic from "@sveltejs/adapter-static";
import adapterCloudflare from "@sveltejs/adapter-cloudflare";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";

/** @type {import('@sveltejs/kit').Config} */
const config = {
  // Consult https://svelte.dev/docs/kit/integrations
  // for more information about preprocessors
  preprocess: vitePreprocess(),
  compilerOptions: {
    sourcemap: true,
  },
  kit: {
    adapter: process.env.CF_PAGES ? adapterCloudflare() : adapterStatic({ fallback: "index.html" }),
  },
};

export default config;
