import { sveltekit } from "@sveltejs/kit/vite";
import { enhancedImages } from "@sveltejs/enhanced-img";
import { defineConfig } from "vite";
import Fuse from "fuse.js";
import { emojis } from "@tiptap/extension-emoji";

const fuseEmojiIndexPlugin = () => {
  const virtualModuleId = "virtual:emoji-index";
  const resolvedVirtualModuleId = "\0" + virtualModuleId;

  const index = Fuse.createIndex(["shortcodes", "tags"], emojis);

  return {
    name: "fuse-emoji-index",
    resolveId(id: string) {
      if (id === virtualModuleId) {
        return resolvedVirtualModuleId;
      }
    },
    load(id: string) {
      if (id === resolvedVirtualModuleId) {
        return `export const index = ${JSON.stringify(index)}`;
      }
    },
  };
};

export default defineConfig({
  server: {
    port: 5174,
  },
  build: {
    sourcemap: false,
  },
  resolve: {
    alias: {
      frecency: "node_modules/frecency/dist/browser/index.js",
    },
  },
  plugins: [enhancedImages(), sveltekit(), fuseEmojiIndexPlugin()],
  optimizeDeps: {
    include: ["@reintersect/ui"],
  },
});
