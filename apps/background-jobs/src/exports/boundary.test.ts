import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "@effect/vitest";

const SOURCE_ROOT = fileURLToPath(new URL("..", import.meta.url));

const ENTRYPOINTS = [
  "exports/index.ts",
  "exports/errors/index.ts",
  "exports/services/index.ts",
  "exports/ai/index.ts",
  "exports/modelContracts.ts",
  "stories/access/index.ts",
].map((entrypoint) => join(SOURCE_ROOT, entrypoint));

const WORKER_ENTRY_PRIVATE = ["instrument.ts", "layers.ts", "runtime.ts"].map((module) =>
  join(SOURCE_ROOT, module),
);

const MODULE_SPECIFIER =
  /\b(?:import|export)\s+(type\s+)?[^"';]*?\bfrom\s*["']([^"']+)["']|\bimport\s*["']([^"']+)["']/g;

const valueSpecifiers = (contents: string) =>
  [...contents.matchAll(MODULE_SPECIFIER)]
    .filter(([, typeOnly]) => !typeOnly)
    .map(([, , fromSpecifier, bareSpecifier]) => fromSpecifier ?? bareSpecifier);

const resolveWorkspaceModule = (specifier: string, importer: string) => {
  if (!(specifier.startsWith("#") || specifier.startsWith("."))) return undefined;

  const base = specifier.startsWith("#")
    ? join(SOURCE_ROOT, specifier.slice(1))
    : resolve(dirname(importer), specifier);

  return [base, `${base}.ts`, join(base, "index.ts")].find(
    (candidate) => candidate.endsWith(".ts") && existsSync(candidate),
  );
};

const findWorkerEntryPrivateChain = () => {
  const walked = new Set<string>();

  const walk = (
    module: string,
    chain: ReadonlyArray<string>,
  ): ReadonlyArray<string> | undefined => {
    if (WORKER_ENTRY_PRIVATE.includes(module)) return chain;
    if (walked.has(module)) return undefined;

    walked.add(module);

    for (const specifier of valueSpecifiers(readFileSync(module, "utf8"))) {
      const imported = resolveWorkspaceModule(specifier, module);
      const found = imported
        ? walk(imported, [...chain, imported.slice(SOURCE_ROOT.length)])
        : undefined;

      if (found) return found;
    }

    return undefined;
  };

  return ENTRYPOINTS.reduce<ReadonlyArray<string> | undefined>(
    (found, entrypoint) => found ?? walk(entrypoint, [entrypoint.slice(SOURCE_ROOT.length)]),
    undefined,
  );
};

describe("package export boundary", () => {
  it("keeps the worker entry's global bootstrap out of the export graph", () => {
    expect(findWorkerEntryPrivateChain()).toBeUndefined();
  });
});
