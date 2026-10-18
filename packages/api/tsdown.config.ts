import { defineConfig } from "tsdown";

export default defineConfig({
  entry: [
    "src/index.ts",
    "src/errors.ts",
    "src/schemas/index.ts",
    "src/server.ts",
    "src/apps/index.ts",
    "src/apps/interactive.ts",
    "src/apps/manifest.ts",
    "src/apps/primitives.ts",
    "src/apps/runtime/index.ts",
  ],
  clean: false,
  codeSplitting: false,
  dts: { enabled: true, resolver: "tsc", sourcemap: true },
  format: "esm",
  outExtensions: () => ({ dts: ".d.mts", js: ".mjs" }),
  platform: "neutral",
  sourcemap: true,
  tsconfig: "./tsconfig.json",
});
