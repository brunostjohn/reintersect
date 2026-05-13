import { defineConfig } from "tsdown";

export default defineConfig({
  entry: [
    "src/exports/index.ts",
    "src/exports/errors/index.ts",
    "src/exports/services/index.ts",
    "src/testFixtures/index.ts",
  ],
  clean: false,
  dts: { enabled: true, sourcemap: true },
  sourcemap: true,
  tsconfig: "./tsconfig.build.json",
  external: ["@opentelemetry/api"],
  inlineOnly: ["marked", "prismjs", "react", "react-email", "tailwindcss"],
});
