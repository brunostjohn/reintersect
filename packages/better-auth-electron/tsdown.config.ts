import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["src/index.ts", "src/client.ts", "src/proxy.ts"],
  tsconfig: "./tsconfig.json",
  dts: true,
});
