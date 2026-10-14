import { FileSystem, Path } from "@effect/platform";
import { NodeFileSystem, NodePath } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Layer, Option, String } from "effect";

const NODE_BUILTIN =
  /(?:from\s*|import\s*\(\s*|require\s*\(\s*)["'](?:node:[^"']+|crypto|fs|fs\/promises|path|os|child_process|buffer|stream|util|url|process|worker_threads|net|http|https|zlib)["']/;

const SPECIFIER = /(?:from\s*|import\s*\(\s*)["']([^"']+)["']/g;

const SHIPPED_SPECIFIER = /^(?:effect|#[\w/-]+|\.\/[\w.-]+)$/;

const sources = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const root = yield* path.fromFileUrl(new URL(".", import.meta.url));
  const entries = yield* fs.readDirectory(root, { recursive: true });

  return yield* Effect.forEach(
    Array.filter(entries, String.endsWith(".ts")),
    (file) => Effect.map(fs.readFileString(path.join(root, file)), (text) => ({ file, text })),
    { concurrency: 8 },
  );
}).pipe(Effect.provide(Layer.merge(NodeFileSystem.layer, NodePath.layer)));

describe("browser safety", () => {
  it.effect("never imports a Node built-in anywhere in src", () =>
    Effect.gen(function* () {
      const files = yield* sources;

      const offenders = Array.filter(files, ({ text }) => NODE_BUILTIN.test(text));

      expect(files.length).toBeGreaterThan(30);
      expect(Array.map(offenders, ({ file }) => file)).toEqual([]);
    }),
  );

  it.effect("ships only effect and package-internal imports", () =>
    Effect.gen(function* () {
      const files = yield* sources;

      const shipped = Array.filter(files, ({ file }) => !file.endsWith(".test.ts"));
      const offenders = Array.flatMap(shipped, ({ file, text }) =>
        Array.filterMap(Array.fromIterable(text.matchAll(SPECIFIER)), ([, specifier = ""]) =>
          SHIPPED_SPECIFIER.test(specifier) ? Option.none() : Option.some(`${file}: ${specifier}`),
        ),
      );

      expect(offenders).toEqual([]);
    }),
  );
});
