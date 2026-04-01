import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["src/index.ts"],
  dts: { enabled: true, sourcemap: true },
  clean: false,
  tsconfig: "./tsconfig.json",
  inlineOnly: false,
  sourcemap: true,
});
