import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["src/index.ts"],
  clean: true,
  tsconfig: "./tsconfig.json",
  dts: { enabled: true, sourcemap: false },
  sourcemap: true,
  inlineOnly: ["marked", "prismjs", "tailwindcss"],
});
