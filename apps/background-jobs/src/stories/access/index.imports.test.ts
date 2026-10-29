import type { PlatformError } from "@effect/platform/Error";
import { FileSystem, Path } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, HashMap, Option, pipe, String } from "effect";
import { vi } from "vitest";
import {
  covers,
  loadAgentChatGates,
  loadMergeCompatibility,
  mergeCompatibility,
  personMergeGate,
} from "./index.ts";

vi.mock("#jobsList", () => {
  throw new Error("The stories access export must not load the job registry");
});

vi.mock("#jobDefinitionsList", () => {
  throw new Error("The stories access export must not load the job definitions");
});

vi.mock("#stories/collab/client", () => {
  throw new Error("The stories access export must not load the collab client");
});

vi.mock("bullmq", () => {
  throw new Error("The stories access export must not load BullMQ");
});

const FORBIDDEN_MODULES = [
  /^jobsList\.ts$/,
  /^jobDefinitionsList\.ts$/,
  /^jobRegistry\.ts$/,
  /^jobs\//,
  /^jobDefinitions\//,
  /^lib\/jobs\//,
  /^ai\//,
  /^exports\/(ai|services)\//,
  /^stories\/collab\//,
  /^stories\/scheduling\.ts$/,
];

const FORBIDDEN_PACKAGES = [/^bullmq$/, /^ai$/, /^@ai-sdk\//, /^@openrouter\//, /^@effect\/ai/];

const VALUE_IMPORT =
  /^(?:import|export)\s+(?!type\b)[^;]*?from\s+"([^"]+)";|^import\s+"([^"]+)";/gm;

type ImportGraph = HashMap.HashMap<string, ReadonlyArray<string>>;

const valueSpecifiers = (source: string) =>
  Array.map(
    Array.fromIterable(source.matchAll(VALUE_IMPORT)),
    (match) => match[1] ?? match[2] ?? "",
  );

const isLocal = (specifier: string) =>
  String.startsWith("#")(specifier) || String.startsWith(".")(specifier);

const importGraph = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const root = path.join(import.meta.dirname, "..", "..");
  const localModule = (importer: string, specifier: string) =>
    pipe(
      Option.liftPredicate(specifier, String.startsWith("#")),
      Option.map((alias) => path.join(root, `${alias.slice(1)}.ts`)),
      Option.orElse(() =>
        Option.map(Option.liftPredicate(specifier, String.startsWith(".")), (relative) =>
          path.resolve(path.dirname(importer), relative),
        ),
      ),
      Option.map((module) => (module.endsWith(".ts") ? module : path.join(module, "index.ts"))),
    );
  const visit = (graph: ImportGraph, module: string): Effect.Effect<ImportGraph, PlatformError> =>
    HashMap.has(graph, module)
      ? Effect.succeed(graph)
      : Effect.flatMap(fileSystem.readFileString(module), (source) => {
          const specifiers = valueSpecifiers(source);

          return Effect.reduce(
            Array.getSomes(Array.map(specifiers, (specifier) => localModule(module, specifier))),
            HashMap.set(graph, module, specifiers),
            visit,
          );
        });

  const reached = yield* visit(HashMap.empty(), path.join(root, "stories", "access", "index.ts"));

  return {
    modules: Array.map(Array.fromIterable(HashMap.keys(reached)), (module) =>
      path.relative(root, module),
    ),
    packages: Array.dedupe(
      Array.filter(
        Array.flatten(Array.fromIterable(HashMap.values(reached))),
        (specifier) => !isLocal(specifier),
      ),
    ),
  };
});

describe("stories access export import boundary", () => {
  it("loads the shared access functions without the job registry, BullMQ or the collab client", () => {
    expect(
      Array.map(
        [covers, loadAgentChatGates, loadMergeCompatibility, mergeCompatibility, personMergeGate],
        (exported) => typeof exported,
      ),
    ).toStrictEqual(Array.replicate("function", 5));
  });

  it.effect("never reaches job, model or collab modules through its own imports", () =>
    Effect.gen(function* () {
      const { modules, packages } = yield* importGraph;

      expect(
        Array.filter(modules, (module) => FORBIDDEN_MODULES.some((re) => re.test(module))),
      ).toStrictEqual([]);
      expect(
        Array.filter(packages, (name) => FORBIDDEN_PACKAGES.some((re) => re.test(name))),
      ).toStrictEqual([]);
      expect(modules).toContain("stories/access/merge.ts");
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
