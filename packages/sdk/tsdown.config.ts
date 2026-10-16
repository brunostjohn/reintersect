import type { UserConfig } from "tsdown";
import { defineConfig } from "tsdown";

const effectExternal = /^(?:@effect\/platform|effect)(?:\/|$)/u;
const cliExternalDependency = /^(?:esbuild|miniflare|react-devtools-core)(?:\/|$)/u;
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
    entry: {
      app: "src/app/index.ts",
      components: "src/components/index.ts",
      index: "src/index.ts",
      "jsx-dev-runtime": "src/jsx-dev-runtime.ts",
      "jsx-runtime": "src/jsx-runtime.ts",
      mcp: "src/mcp/index.ts",
      recipes: "src/recipes/index.ts",
      testing: "src/testing/index.ts",
    },
    inlineOnly: [asyncBundledDependency],
    name: "async",
    noExternal: [/.*/u],
  },
  {
    ...commonConfig,
    clean: false,
    entry: {
      app: "src/effect/app.ts",
      index: "src/effect.ts",
      "jsx-dev-runtime": "src/effect-jsx-dev-runtime.ts",
      "jsx-runtime": "src/effect-jsx-runtime.ts",
      recipes: "src/recipes/effect.ts",
      testing: "src/testing/effect.ts",
    },
    external: [effectExternal],
    inlineOnly: [/^emoji-regex(?:\/|$)/u],
    name: "effect",
    noExternal: [/.*/u],
    outDir: "dist/effect",
  },
  {
    clean: false,
    banner: { js: "#!/usr/bin/env node" },
    dts: false,
    entry: { index: "src/cli/bin.ts" },
    external: [cliExternalDependency],
    format: "esm",
    inlineOnly: false,
    minify: true,
    name: "cli",
    noExternal: [/.*/u],
    outDir: "dist/cli",
    outExtensions: () => ({ js: ".mjs" }),
    platform: "node",
    sourcemap: false,
    tsconfig: "./tsconfig.bundle.json",
  },
]);
