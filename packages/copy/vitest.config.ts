import { defineConfig } from "vitest/config";
import { copyVitePlugin } from "./src/vite.ts";

export default defineConfig({
  plugins: [copyVitePlugin()],
  test: {
    include: ["src/**/*.test.ts", "scripts/**/*.test.ts"],
  },
});
