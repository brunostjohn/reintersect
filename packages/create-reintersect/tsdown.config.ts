import { defineConfig } from "tsdown";
import { BUILD_DEFINES } from "./buildConstants.ts";

export default defineConfig({
  banner: { js: "#!/usr/bin/env node" },
  clean: true,
  define: { ...BUILD_DEFINES, "process.env.NODE_ENV": JSON.stringify("production") },
  deps: { neverBundle: [/^react-devtools-core(?:\/|$)/u], onlyBundle: false },
  dts: false,
  entry: { index: "src/bin.ts" },
  format: "esm",
  minify: true,
  outDir: "dist",
  outExtensions: () => ({ js: ".mjs" }),
  platform: "node",
  sourcemap: false,
  target: "node22",
  tsconfig: "./tsconfig.json",
});
