import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["src/index.ts", "src/services/index.ts", "src/errors/index.ts"],
  tsconfig: "./tsconfig.json",
  dts: true,
});
