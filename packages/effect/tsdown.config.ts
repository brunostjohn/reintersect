import { defineConfig } from "tsdown";

// unbundle keeps a 1:1 source->output mapping with stable file names. The
// previous bundled output used content-hashed shared chunks whose names
// changed on every build, which forced tsserver to drop its module
// resolution cache each rebuild.
export default defineConfig([
  {
    entry: [
      "src/index.ts",
      "src/services/index.ts",
      "src/telemetry.ts",
      "src/utils/index.ts",
      "src/testFixtures/index.ts",
      "src/ai/index.ts",
      "src/imageVariants/index.ts",
      "src/emojiColours/index.ts",
    ],
    clean: false,
    unbundle: true,
    tsconfig: "./tsconfig.json",
    external: ["bun"],
    dts: { enabled: true, resolver: "tsc", sourcemap: false },
    sourcemap: true,
  },
  {
    entry: ["src/clientServices/index.ts"],
    outDir: "dist/clientServices",
    clean: false,
    unbundle: true,
    tsconfig: "./tsconfig.json",
    dts: { enabled: true, resolver: "tsc", sourcemap: false },
    sourcemap: true,
    platform: "browser",
  },
  {
    entry: ["src/clientUtils/index.ts"],
    outDir: "dist/clientUtils",
    clean: false,
    unbundle: true,
    tsconfig: "./tsconfig.json",
    dts: { enabled: true, resolver: "tsc", sourcemap: false },
    sourcemap: true,
    platform: "browser",
  },
  {
    entry: ["src/errors/index.ts", "src/types/index.ts", "src/schema/index.ts"],
    outDir: "dist/non-services",
    clean: false,
    unbundle: true,
    tsconfig: "./tsconfig.json",
    dts: { enabled: true, resolver: "tsc", sourcemap: false },
    sourcemap: true,
    platform: "browser",
  },
]);
