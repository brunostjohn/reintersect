import { FileSystem, Path } from "@effect/platform";
import { Effect, Schema } from "effect";
import { readJsonFixture } from "#evals/corpus";
import { storyArtifactDirectory } from "#evals/stories/runs/artifacts";
import { SnapshotGoldSchema } from "#evals/stories/snapshot/gold";
import { SnapshotCanariesSchema } from "#evals/stories/snapshot/plant";

export const SNAPSHOT_SUITE_DIRECTORY = "snapshot";

export const SNAPSHOT_FILES = {
  canaries: "canaries.json",
  gold: "gold.json",
  spotCheck: "spot-check.md",
} as const;

export type SnapshotFile = keyof typeof SNAPSHOT_FILES;

export interface SnapshotPathOptions {
  readonly name: string;
  readonly file: SnapshotFile;
}

export const snapshotPath = Effect.fn("evals.stories.snapshot.path")(function* ({
  name,
  file,
}: SnapshotPathOptions) {
  const path = yield* Path.Path;

  const directory = yield* storyArtifactDirectory({ suite: SNAPSHOT_SUITE_DIRECTORY, part: name });

  return path.join(directory, SNAPSHOT_FILES[file]);
});

export interface WriteSnapshotFileOptions extends SnapshotPathOptions {
  readonly contents: string;
}

export const writeSnapshotFile = Effect.fn("evals.stories.snapshot.write")(function* ({
  name,
  file,
  contents,
}: WriteSnapshotFileOptions) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const target = yield* snapshotPath({ name, file });

  yield* fileSystem.makeDirectory(path.dirname(target), { recursive: true });
  yield* fileSystem.writeFileString(target, contents);

  return target;
});

export interface WriteSnapshotJsonOptions<A, I> extends SnapshotPathOptions {
  readonly schema: Schema.Schema<A, I>;
  readonly value: A;
}

export const writeSnapshotJson = <A, I>(options: WriteSnapshotJsonOptions<A, I>) =>
  Effect.flatMap(Schema.encode(options.schema)(options.value), (encoded) =>
    writeSnapshotFile({ ...options, contents: JSON.stringify(encoded, null, 2) }),
  );

export const readSnapshotCanaries = (name: string) =>
  Effect.flatMap(snapshotPath({ name, file: "canaries" }), (target) =>
    readJsonFixture(target, SnapshotCanariesSchema),
  );

export const readSnapshotGold = (name: string) =>
  Effect.flatMap(snapshotPath({ name, file: "gold" }), (target) =>
    readJsonFixture(target, SnapshotGoldSchema),
  );
