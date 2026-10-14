import { FileSystem, Path } from "@effect/platform";
import { Array, Clock, Effect } from "effect";

export const EXPERIMENTS_DIRECTORY = "../../.claude/experiments";

export const suiteDirectory = (suite: string) => `${EXPERIMENTS_DIRECTORY}/structuring-${suite}`;

export const predictionFileName = (system: string) =>
  `predictions.${system.replace(/:/g, "-")}.jsonl`;

const jsonLines = (rows: ReadonlyArray<unknown>) =>
  Array.join(
    Array.map(rows, (row) => `${JSON.stringify(row)}\n`),
    "",
  );

export interface JsonlFile {
  readonly name: string;
  readonly rows: ReadonlyArray<unknown>;
}

export interface WriteRunOptions {
  readonly directory: string;
  readonly files: ReadonlyArray<JsonlFile>;
}

export const writeJsonlFiles = Effect.fn("evals.structuring.writeJsonl")(function* ({
  directory,
  files,
}: WriteRunOptions) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  yield* fileSystem.makeDirectory(directory, { recursive: true });

  return yield* Effect.forEach(files, ({ name, rows }) => {
    const target = path.resolve(directory, name);

    return Effect.as(fileSystem.writeFileString(target, jsonLines(rows)), [name, target] as const);
  });
});

export interface WriteArtifactOptions {
  readonly directory: string;
  readonly artifact: unknown;
}

export const writeRunArtifact = Effect.fn("evals.structuring.writeArtifact")(function* ({
  directory,
  artifact,
}: WriteArtifactOptions) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const target = path.join(directory, "run.json");

  yield* fileSystem.makeDirectory(directory, { recursive: true });
  yield* fileSystem.writeFileString(target, JSON.stringify(artifact, null, 2));

  return target;
});

export const timestampedName = Effect.fn("evals.structuring.timestampedName")(function* (
  prefix: string,
) {
  const now = yield* Clock.currentTimeMillis;

  return `${prefix}-${now}`;
});
