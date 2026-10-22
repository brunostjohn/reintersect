import { FileSystem, Path } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, String } from "effect";
import { jobDefinitions } from "#jobDefinitionsList";
import { jobs } from "#jobsList";

const HANDLER_IMPORTS = [
  /^#jobs\/(?!.+\/types$)/,
  /^#lib\/jobs\/(index|implementJob|worker|processor)$/,
  /^#exports\/(ai|services)\/index$/,
  /^#ai\/clientTools\/index$/,
  /^@reintersect\/effect\/services$/,
  /^#circleChat\/mention\/run$/,
];

const VALUE_IMPORT =
  /^(?:import|export)\s+(?!type\b)[^;]*?from\s+"([^"]+)";|^import\s+"([^"]+)";|\bimport\(\s*"([^"]+)"\s*\)/gm;

const valueImports = (source: string) =>
  Array.map(
    Array.fromIterable(source.matchAll(VALUE_IMPORT)),
    (match) => match[1] ?? match[2] ?? match[3] ?? "",
  );

describe("jobDefinitions", () => {
  it("registers exactly the jobs the worker consumes", () => {
    const ids = (entries: ReadonlyArray<{ readonly id: string }>) =>
      Array.sort(
        Array.map(entries, ({ id }) => id),
        String.Order,
      );

    expect(ids(jobDefinitions)).toEqual(ids(jobs));
  });

  it("builds every handler from the definition the scheduler uses", () => {
    const definitionsById = new Map(
      Array.map(jobDefinitions, (definition) => [definition.id, definition]),
    );

    for (const job of jobs) {
      const definition = definitionsById.get(job.id);

      expect(job.payload).toBe(definition?.payload);
      expect(job.client).toBe(definition?.client);
    }
  });

  it.effect("keeps handler code out of definition modules", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;

      const root = path.join(import.meta.dirname, "jobDefinitions");
      const files = yield* fileSystem.readDirectory(root, { recursive: true });
      const sources = Array.filter(files, (file) => file.endsWith(".ts"));

      const violations = yield* Effect.forEach(sources, (file) =>
        fileSystem
          .readFileString(path.join(root, file))
          .pipe(
            Effect.map((source) =>
              Array.filter(valueImports(source), (specifier) =>
                HANDLER_IMPORTS.some((pattern) => pattern.test(specifier)),
              ).map((specifier) => `${file}: ${specifier}`),
            ),
          ),
      );

      expect(Array.flatten(violations)).toEqual([]);
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
