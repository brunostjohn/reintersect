import { defineConfig } from "tsdown";

export default defineConfig([
  {
    entry: ["./exports.ts"],
    clean: false,
    dts: { enabled: true, sourcemap: false },
    sourcemap: true,
    format: "esm",
    shims: false,
    minify: false,
    platform: "neutral",
    tsconfig: "./tsconfig.build.json",
    inlineOnly: ["clsx", "class-variance-authority", "tailwind-merge"],
    external: ["react-native-screens", "nativewind"],
    inputOptions: {
      transform: {
        jsx: "preserve",
      },
      moduleTypes: {
        ".mjs": "jsx",
        ".js": "jsx",
      },
    },
  },
]);
