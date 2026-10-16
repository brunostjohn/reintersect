import type { Stack } from "#types";
import { Match } from "effect";
import { jsonFile } from "./layout";

const COMPILER_OPTIONS = {
  target: "ES2022",
  lib: ["ES2022", "DOM", "DOM.Iterable", "ESNext.Disposable"],
  module: "ESNext",
  moduleResolution: "Bundler",
  moduleDetection: "force",
  jsx: "react-jsx",
  jsxImportSource: "@reintersect/sdk",
  strict: true,
  skipLibCheck: true,
  noEmit: true,
  allowImportingTsExtensions: true,
  isolatedModules: true,
  resolveJsonModule: true,
};

const NEXT_OPTIONS = {
  allowJs: true,
  esModuleInterop: true,
  incremental: true,
  plugins: [{ name: "next" }],
  paths: { "@/*": ["./src/*"] },
};

const tsconfigOf = (stack: Stack) =>
  Match.value(stack.template).pipe(
    Match.when("hosted", () => ({
      compilerOptions: { ...COMPILER_OPTIONS, types: [] },
      include: ["src"],
    })),
    Match.when("next", () => ({
      compilerOptions: { ...COMPILER_OPTIONS, ...NEXT_OPTIONS, types: ["node"] },
      include: ["next-env.d.ts", "src", ".next/types/**/*.ts"],
      exclude: ["node_modules"],
    })),
    Match.when("hono-bun", () => ({
      compilerOptions: { ...COMPILER_OPTIONS, types: ["bun"] },
      include: ["src"],
    })),
    Match.when("effect", () => ({
      compilerOptions: { ...COMPILER_OPTIONS, types: ["node"] },
      include: ["src"],
    })),
    Match.exhaustive,
  );

export const tsconfigJson = (stack: Stack) => jsonFile(tsconfigOf(stack));
