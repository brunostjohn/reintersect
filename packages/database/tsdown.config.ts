import { defineConfig } from "tsdown";

export default defineConfig([
  {
    entry: [
      "src/index.ts",
      "generatedClient/client.ts",
      "generatedEffect/index.ts",
      "src/drizzle/index.ts",
      "src/drizzle/bun.ts",
      "src/drizzle/pg.ts",
    ],
    // Deliberately not cleaned: all four configs share this outDir, and
    // build.dependsOn is ["codegen", "^codegen"], so consumers' builds read
    // dist/ while database#build is still running. Wiping it races them.
    clean: false,
    tsconfig: "./tsconfig.json",
    sourcemap: true,
    dts: { enabled: true, sourcemap: false },
    inlineOnly: ["@prisma/client", "@prisma/client-runtime-utils"],
  },
  {
    entry: ["src/zero/drizzle.ts"],
    clean: false,
    tsconfig: "./tsconfig.json",
    sourcemap: true,
    dts: { enabled: true, sourcemap: false },
    inlineOnly: [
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
    ],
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
    dts: { enabled: true, sourcemap: false },
    inlineOnly: [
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
    ],
    inputOptions: {
      resolve: {
        alias: {
          "@databases/sql": "@databases/sql/web",
        },
      },
    },
    tsconfig: "./tsconfig.json",
  },
  {
    format: "esm",
    shims: false,
    clean: false,
    platform: "browser",
    entry: ["src/zero/internals.ts"],
    sourcemap: true,
    dts: { enabled: true, sourcemap: false },
    inlineOnly: [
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
    ],
    inputOptions: {
      resolve: {
        alias: {
          "@databases/sql": "@databases/sql/web",
        },
      },
    },
    tsconfig: "./tsconfig.json",
  },
]);
