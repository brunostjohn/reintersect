import { defineConfig } from "tsdown";

export default defineConfig([
  {
    entry: [
      "src/index.ts",
      "src/helpers/index.ts",
      "src/mutations/index.ts",
      "src/effect/client.ts",
      "src/effect/query.ts",
      "src/effect/errors.ts",
    ],
    clean: false,
    tsconfig: "./tsconfig.build.json",
    platform: "browser",
    format: "esm",
    sourcemap: true,
    codeSplitting: false,
    dts: { enabled: true, resolver: "tsc", sourcemap: false },
  },
  {
    entry: ["src/server/index.ts"],
    clean: false,
    outDir: "dist/server",
    outExtensions: () => ({ js: ".js", dts: ".d.ts" }),
    tsconfig: "./tsconfig.build.json",
    platform: "node",
    format: "esm",
    sourcemap: true,
    codeSplitting: false,
    dts: { enabled: true, resolver: "tsc", sourcemap: false },
  },
]);
