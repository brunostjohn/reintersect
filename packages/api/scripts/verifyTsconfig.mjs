import { execFileSync } from "node:child_process";

// tsc6 (the TypeScript 6 compat compiler that backs svelte-check and the
// editor's JS API) is used deliberately: the native TypeScript 7 binary omits
// `plugins` from --showConfig, so it cannot verify this contract. The plugin
// entry itself lives in @reintersect/typescript-config/base.json and carries
// the Effect exit-code severity options.
const config = JSON.parse(
  execFileSync("pnpm", ["exec", "tsc6", "--showConfig"], { encoding: "utf8" }),
);
const plugins = config.compilerOptions?.plugins ?? [];

if (!plugins.some((plugin) => plugin.name === "@effect/language-service")) {
  throw new Error("The effective TypeScript configuration is missing the Effect language service.");
}
