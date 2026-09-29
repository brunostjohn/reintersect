import type { CircleAgentEvalFixture } from "#evals/circleAgent/types";
import { createHash } from "node:crypto";
import { FileSystem, Path } from "@effect/platform";
import { Array, Effect } from "effect";
import {
  CircleAgentEvalExpectedSchema,
  CircleAgentEvalInputSchema,
} from "#evals/circleAgent/types";
import {
  readAllNumberedFixtureDirectories,
  readJsonFixture,
  readNumberedFixtureDirectories,
} from "#evals/corpus";

const sha256 = (value: string | Uint8Array) => createHash("sha256").update(value).digest("hex");

const readCircleAgentFixture = Effect.fn("evals.circleAgent.readFixture")(function* (
  directory: string,
  name: string,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const input = yield* readJsonFixture(
    path.join(directory, "input.json"),
    CircleAgentEvalInputSchema,
  );
  const imageFiles = yield* Effect.forEach(input.images, ({ assetId, file, mediaType }) =>
    Effect.map(fileSystem.readFile(path.join(directory, file)), (bytes) => ({
      assetId,
      mediaType,
      bytes,
      sha256: sha256(bytes),
    })),
  );

  return {
    name: name.replace(/\.json$/, ""),
    input,
    expected: yield* readJsonFixture(
      path.join(directory, "expected.json"),
      CircleAgentEvalExpectedSchema,
    ),
    imageFiles,
  } satisfies CircleAgentEvalFixture;
});

const unwrap = (entries: ReadonlyArray<{ readonly value: CircleAgentEvalFixture }>) =>
  Array.map(entries, ({ value }) => value);

export const readCircleAgentFixtures = (directory: string) =>
  readNumberedFixtureDirectories(directory, readCircleAgentFixture).pipe(Effect.map(unwrap));

export const readAllCircleAgentFixtures = (directory: string) =>
  readAllNumberedFixtureDirectories(directory, readCircleAgentFixture).pipe(Effect.map(unwrap));

export const circleAgentCorpusHash = (fixtures: ReadonlyArray<CircleAgentEvalFixture>) =>
  sha256(
    JSON.stringify(
      Array.map(fixtures, ({ name, input, expected, imageFiles }) => ({
        name,
        input,
        expected,
        images: Array.map(imageFiles, (file) => file.sha256),
      })),
    ),
  );
