import { copyFile } from "node:fs/promises";
import { join } from "node:path";
import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["src/index.ts"],
  clean: false,
  tsconfig: "./tsconfig.json",
  dts: { enabled: true, sourcemap: true },
  sourcemap: true,
  format: "commonjs",
  fixedExtension: false,
  hooks: {
    "build:done": async ({ options: { outDir } }) => {
      await copyFile(join("./", "package.json"), join(outDir, "package.json"));
    },
  },
  // inlineOnly: ["@prisma/generator-helper", "@prisma/debug"],
});
