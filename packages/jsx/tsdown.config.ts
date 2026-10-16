import { defineConfig } from "tsdown";

export default defineConfig({
  entry: [
    "src/index.ts",
    "src/jsx-runtime.ts",
    "src/jsx-dev-runtime.ts",
    "src/internal/index.ts",
    "src/schema/index.ts",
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
