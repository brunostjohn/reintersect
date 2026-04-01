import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["src/exports.ts"],
  clean: false,
  tsconfig: "./tsconfig.json",
  dts: { enabled: true, sourcemap: true, emitDtsOnly: true, emitJs: false },
  sourcemap: true,
  platform: "browser",
  inlineOnly: ["@electron-toolkit/preload"],
});
