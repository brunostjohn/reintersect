import { defineConfig } from "tsdown";

export default defineConfig([
  {
    entry: [
      "src/index.ts",
      "src/services/index.ts",
      "src/utils/index.ts",
      "src/testFixtures/index.ts",
    ],
    clean: false,
    tsconfig: "./tsconfig.json",
    external: ["bun"],
    dts: { enabled: true, sourcemap: true },
    sourcemap: true,
    inlineOnly: ["@sentry/core", "loops"],
  },
  {
    entry: ["src/clientServices/index.ts"],
    outDir: "dist/clientServices",
    clean: false,
    tsconfig: "./tsconfig.json",
    dts: { enabled: true, sourcemap: true },
    sourcemap: true,
    platform: "browser",
    inlineOnly: ["@prisma/adapter-pg"],
  },
  {
    entry: ["src/errors/index.ts", "src/types/index.ts", "src/schema/index.ts"],
    outDir: "dist/non-services",
    clean: false,
    tsconfig: "./tsconfig.json",
    dts: { enabled: true, sourcemap: true },
    sourcemap: true,
    platform: "browser",
    inlineOnly: ["@prisma/adapter-pg"],
  },
]);
