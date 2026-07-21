import { execFileSync } from "node:child_process";

const config = JSON.parse(
  execFileSync("pnpm", ["exec", "tsc", "--showConfig"], { encoding: "utf8" }),
);
const plugins = config.compilerOptions?.plugins ?? [];

if (!plugins.some((plugin) => plugin.name === "@effect/language-service")) {
  throw new Error("The effective TypeScript configuration is missing the Effect language service.");
}
