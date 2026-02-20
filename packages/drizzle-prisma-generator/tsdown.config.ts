import { copyFile } from "node:fs/promises";
import { join } from "node:path";
import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["src/index.ts"],
  tsconfig: "./tsconfig.json",
  dts: true,
  format: "commonjs",
  fixedExtension: false,
  hooks: {
    "build:done": async ({ options: { outDir } }) => {
      await copyFile(join("./", "package.json"), join(outDir, "package.json"));
      await copyFile(join("./", "README.md"), join(outDir, "README.md"));
    },
  },
  // inlineOnly: ["@prisma/generator-helper", "@prisma/debug"],
});
