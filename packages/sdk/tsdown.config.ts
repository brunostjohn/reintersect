import type { UserConfig } from "tsdown";
import { defineConfig } from "tsdown";

const effectExternal = /^(?:@effect\/platform|effect)(?:\/|$)/u;
const asyncBundledDependency =
  /^(?:@effect\/platform|@standard-schema\/spec|effect|emoji-regex|fast-check|find-my-way-ts|msgpackr|multipasta|pure-rand)(?:\/|$)/u;

const commonConfig = {
  dts: {
    build: true,
    enabled: true,
    newContext: true,
    resolver: "tsc",
    sourcemap: false,
    tsconfig: "./tsconfig.build.json",
  },
  minify: true,
  format: "esm",
  outExtensions: () => ({ dts: ".d.mts", js: ".mjs" }),
  platform: "neutral",
  sourcemap: false,
  tsconfig: "./tsconfig.bundle.json",
} satisfies UserConfig;

export default defineConfig([
  {
    ...commonConfig,
    clean: false,
    define: { __REINTERSECT_JSX_NAMESPACE__: '"@reintersect/sdk"' },
    entry: ["src/index.ts", "src/jsx-runtime.ts", "src/jsx-dev-runtime.ts"],
    inlineOnly: [asyncBundledDependency],
    name: "async",
    noExternal: [/.*/u],
  },
  {
    ...commonConfig,
    clean: false,
    define: { __REINTERSECT_JSX_NAMESPACE__: '"@reintersect/sdk/effect"' },
    entry: {
      index: "src/effect.ts",
      "jsx-dev-runtime": "src/effect-jsx-dev-runtime.ts",
      "jsx-runtime": "src/effect-jsx-runtime.ts",
    },
    external: [effectExternal],
    inlineOnly: [/^emoji-regex(?:\/|$)/u],
    name: "effect",
    noExternal: [/.*/u],
    outDir: "dist/effect",
  },
]);
