import type { SourceFile } from "./types";
import { FileSystem, Path } from "@effect/platform";
import { Array, Effect, HashSet, Option } from "effect";

const SOURCE_FILE = /\.(?:ts|tsx|mts|cts|js|jsx|mjs)$/u;

const DECLARATION_FILE = /\.d\.[cm]?ts$/u;

const IGNORED_DIRECTORIES = HashSet.make("node_modules", "dist", "build", "out", "coverage");

const MAX_SOURCE_FILES = 2000;

const MAX_SOURCE_BYTES = 512 * 1024;

const MAX_DIRECTORY_DEPTH = 12;

const isIgnoredDirectory = (name: string) =>
  name.startsWith(".") || HashSet.has(IGNORED_DIRECTORIES, name);

const isSourceFile = (name: string, info: FileSystem.File.Info) =>
  SOURCE_FILE.test(name) && !DECLARATION_FILE.test(name) && Number(info.size) <= MAX_SOURCE_BYTES;

const listSources = (
  directory: string,
  depth: number,
): Effect.Effect<ReadonlyArray<string>, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    const names = yield* fs.readDirectory(directory).pipe(Effect.orElseSucceed(() => []));
    const entries = yield* Effect.forEach(names, (name) => {
      const child = path.join(directory, name);

      return fs.stat(child).pipe(
        Effect.map((info) => ({ child, info, name })),
        Effect.option,
      );
    });
    const present = Array.getSomes(entries);
    const files = Array.filterMap(present, ({ child, info, name }) =>
      info.type === "File" && isSourceFile(name, info) ? Option.some(child) : Option.none(),
    );
    const directories = Array.filter(
      present,
      ({ info, name }) =>
        info.type === "Directory" && !isIgnoredDirectory(name) && depth < MAX_DIRECTORY_DEPTH,
    );
    const nested = yield* Effect.forEach(directories, ({ child }) => listSources(child, depth + 1));

    return [...files, ...Array.flatten(nested)];
  });

export const readProjectSources = Effect.fn("cli.check.sources")(function* (root: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const files = yield* listSources(root, 0);
  const read = yield* Effect.forEach(Array.take(files, MAX_SOURCE_FILES), (file) =>
    fs.readFileString(file).pipe(
      Effect.map((text): SourceFile => ({ path: path.relative(root, file), text })),
      Effect.option,
    ),
  );

  return Array.getSomes(read);
});
