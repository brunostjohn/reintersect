import { resolve } from "node:path";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite";

export default defineConfig({
  build: {
    lib: {
      entry: resolve(__dirname, "dist/components/tiptap/extensions/index.js"),
      name: "Extensions",
      fileName: "extensions",
    },
    outDir: "dist-extensions",
    sourcemap: true,
  },
  plugins: [svelte()],
});
