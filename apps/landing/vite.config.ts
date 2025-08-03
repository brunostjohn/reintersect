import { sveltekit } from "@sveltejs/kit/vite";
import { enhancedImages } from "@sveltejs/enhanced-img";
import { defineConfig } from "vite";

export default defineConfig({
  server: {
    port: 5174,
  },
  build: {
    sourcemap: false,
  },
  resolve: {
    alias: {
      frecency: "node_modules/frecency/dist/browser",
    },
  },
  plugins: [enhancedImages(), sveltekit()],
  optimizeDeps: {
    include: ["@reintersect/ui", "frecency"],
  },
  ssr: {
    // optimizeDeps: {
    //   include: ["@reintersect/ui", "frecency"],
    // },
  },
});
