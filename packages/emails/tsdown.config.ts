import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["src/index.ts"],
  clean: false,
  tsconfig: "./tsconfig.json",
  dts: { enabled: true, sourcemap: true },
  sourcemap: true,
  inlineOnly: ["marked", "prismjs", "tailwindcss"],
});
