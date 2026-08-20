import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["src/exports.ts"],
  clean: false,
  tsconfig: "./tsconfig.json",
  dts: { enabled: true, sourcemap: false, emitDtsOnly: true, emitJs: false, resolver: "tsc" },
  sourcemap: true,
  platform: "browser",
  inlineOnly: ["@electron-toolkit/preload"],
});
