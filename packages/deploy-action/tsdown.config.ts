import { defineConfig } from "tsdown";

export default defineConfig({
  clean: true,
  deps: { onlyBundle: false },
  dts: false,
  entry: { index: "src/main.ts" },
  format: "esm",
  minify: false,
  outDir: "dist",
  outExtensions: () => ({ js: ".js" }),
  platform: "node",
  sourcemap: false,
  target: "node24",
  tsconfig: "./tsconfig.json",
});
