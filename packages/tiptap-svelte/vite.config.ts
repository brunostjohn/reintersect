import { copyVitePlugin } from "@reintersect/copy/vite";
import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [sveltekit(), copyVitePlugin()],
});
