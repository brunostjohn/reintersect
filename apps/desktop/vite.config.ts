import { defineConfig } from "vite";

export default defineConfig({
  build: {
    sourcemap: true,
    lib: {
      entry: ["src/index.ts", "src/preload.ts"],
      formats: ["cjs", "es"],
      fileName: (format, entryname) => `${entryname}.${format === "cjs" ? "cjs" : "js"}`,
    },
  },
});
