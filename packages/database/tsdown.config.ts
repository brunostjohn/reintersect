import { defineConfig } from "tsdown";

export default defineConfig([
  {
    entry: [
      "src/index.ts",
      "generatedClient/client.ts",
      "generatedEffect/index.ts",
      "src/drizzle/index.ts",
      "src/drizzle/bun.ts",
    ],
    tsconfig: "./tsconfig.json",
  },
  // {
  //   entry: ["src/zero/react-native.ts", "src/zero/expo-sqlite.ts"],
  //   tsconfig: "./tsconfig.json",
  //   inlineOnly: false,
  // },
  {
    entry: ["src/zero/drizzle.ts"],
    tsconfig: "./tsconfig.json",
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
    platform: "browser",
    entry: [
      "src/zero/index.ts",
      "src/zero/react.ts",
      "generatedZero/schema.ts",
      "src/zero/server.ts",
    ],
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
    tsconfig: "./tsconfig.json",
  },
]);
