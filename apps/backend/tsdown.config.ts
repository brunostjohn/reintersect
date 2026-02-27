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
    tsconfig: "./tsconfig.json",
    platform: "browser",
    dts: { enabled: true, resolver: "tsc" },
  },
  {
    entry: ["src/zero/index.ts"],
    tsconfig: "./tsconfig.json",
    platform: "browser",
    dts: false,
  },
]);
