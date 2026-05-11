import { defineConfig } from "tsdown";

export default defineConfig([
  {
    entry: [
      "src/auth/acl/index.ts",
      "src/meilisearch.ts",
      "src/client.ts",
      "src/schema/index.ts",
      "src/auth/clientPlugins/index.ts",
    ],
    clean: false,
    tsconfig: "./tsconfig.build.json",
    platform: "browser",
    sourcemap: true,
    dts: { enabled: true, resolver: "tsc", sourcemap: true },
  },
  {
    entry: ["src/zero/index.ts"],
    outDir: "dist/zero",
    clean: false,
    tsconfig: "./tsconfig.build.json",
    platform: "browser",
    sourcemap: true,
    dts: { enabled: true, resolver: "tsc", sourcemap: true },
  },
  {
    entry: ["src/auth/auth-types.ts", "src/rivet/registry.ts", "src/auth/acl/index.ts"],
    clean: false,
    tsconfig: "./tsconfig.build.json",
    sourcemap: true,
    platform: "browser",
    dts: { emitDtsOnly: true, emitJs: false, resolver: "tsc", sourcemap: true, enabled: true },
    inlineOnly: false,
  },
]);
