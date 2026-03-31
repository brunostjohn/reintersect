import { defineConfig } from "tsdown";

export default defineConfig([
  {
    entry: ["src/markdown/index.ts", "src/isomorphic/index.ts", "src/errors/index.ts"],
    clean: false,
    dts: { enabled: true, sourcemap: true },
    sourcemap: true,
    format: "esm",
    shims: false,
    platform: "browser",
    tsconfig: "./tsconfig.json",
  },
  {
    entry: ["src/index.ts", "src/server/index.ts", "src/utils/index.ts"],
    clean: false,
    dts: { enabled: true, sourcemap: true },
    sourcemap: true,
    inlineOnly: [
      "remove-markdown",
      "node-html-markdown",
      "he",
      "node-html-parser",
      "domelementtype",
      "domhandler",
      "entities",
      "dom-serializer",
      "domutils",
      "boolbase",
      "css-what",
      "css-select",
      "nth-check",
    ],
    tsconfig: "./tsconfig.json",
  },
]);
