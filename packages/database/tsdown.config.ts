import { defineConfig } from "tsdown";

// Node configs are unbundled (1:1 source->output, stable names) so rebuilds
// stop renaming chunks and duplicating the Prisma client surface into every
// entry's dts (~116MB of near-identical client-*.d.mts before this change).
// Browser configs stay bundled: they bake in the @databases/sql -> web alias,
// which requires bundling.
const BROWSER_ONLY_BUNDLE = [
  "@rocicorp/zero",
  "@badrap/valita",
  "@rocicorp/logger",
  "@standard-schema/spec",
  "@rocicorp/resolver",
  "compare-utf8",
  "@rocicorp/lock",
  "js-xxhash",
  "@databases/validate-unicode",
  "@databases/escape-identifier",
  "@databases/sql",
  "json-custom-numbers",
];

// The multi-entry browser config below intentionally keeps code splitting:
// the zero lane must inline exactly ONE shared copy of @rocicorp/zero's
// types, because packages/zero augments DefaultTypes on the copy reachable
// through "@reintersect/database/zero". Per-entry bundling would inline one
// copy per entry and leave the server entry's copy unaugmented (observed as
// Layer<..., unknown, unknown> in consumers). The single-entry internals
// config disables splitting for stable output names.

export default defineConfig([
  {
    name: "database/node",
    entry: [
      "src/index.ts",
      "generatedClient/client.ts",
      "generatedEffect/index.ts",
      "src/drizzle/index.ts",
      "src/drizzle/bun.ts",
      "src/drizzle/pg.ts",
    ],
    // Safe to clean here: no export points at dist any more, so nothing reads
    // this directory while database#build is running. Before the source-first
    // change it was shared with consumers' builds and had to stay uncleaned.
    clean: true,
    unbundle: true,
    tsconfig: "./tsconfig.json",
    sourcemap: true,
    dts: { enabled: true, resolver: "tsc", sourcemap: false },
  },
  {
    name: "database/drizzle",
    entry: ["src/zero/drizzle.ts"],
    clean: false,
    unbundle: true,
    tsconfig: "./tsconfig.json",
    sourcemap: true,
    dts: { enabled: true, resolver: "tsc", sourcemap: false },
  },
  {
    format: "esm",
    shims: false,
    clean: false,
    platform: "browser",
    entry: [
      "src/zero/index.ts",
      "src/zero/react.ts",
      "generatedZero/schema.ts",
      "src/zero/server.ts",
    ],
    sourcemap: true,
    dts: { enabled: true, resolver: "tsc", sourcemap: false },
    deps: { onlyBundle: BROWSER_ONLY_BUNDLE },
    inputOptions: {
      resolve: {
        alias: {
          "@databases/sql": "@databases/sql/web",
        },
      },
    },
    tsconfig: "./tsconfig.json",
    name: "database/zero",
  },
  {
    format: "esm",
    shims: false,
    clean: false,
    platform: "browser",
    entry: ["src/zero/internals.ts"],
    sourcemap: true,
    dts: { enabled: true, resolver: "tsc", sourcemap: false },
    deps: { onlyBundle: BROWSER_ONLY_BUNDLE },
    inputOptions: {
      resolve: {
        alias: {
          "@databases/sql": "@databases/sql/web",
        },
      },
    },
    outputOptions: (opts) => ({
      ...opts,
      codeSplitting: false,
    }),
    tsconfig: "./tsconfig.json",
    name: "database/zero-internals",
  },
  {
    format: "esm",
    shims: false,
    clean: false,
    platform: "browser",
    entry: ["src/browser.ts"],
    sourcemap: true,
    dts: { enabled: true, resolver: "tsc", sourcemap: false },
    tsconfig: "./tsconfig.json",
    name: "database/browser",
  },
]);
