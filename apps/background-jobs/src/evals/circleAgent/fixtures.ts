import type { CircleAgentEvalFixture } from "#evals/circleAgent/types";
import { createHash } from "node:crypto";
import { Path } from "@effect/platform";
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

const readCircleAgentFixture = Effect.fn("evals.circleAgent.readFixture")(function* (
  directory: string,
  name: string,
) {
  const path = yield* Path.Path;

  return {
    name: name.replace(/\.json$/, ""),
    input: yield* readJsonFixture(path.join(directory, "input.json"), CircleAgentEvalInputSchema),
    expected: yield* readJsonFixture(
      path.join(directory, "expected.json"),
      CircleAgentEvalExpectedSchema,
    ),
  } satisfies CircleAgentEvalFixture;
});

const unwrap = (entries: ReadonlyArray<{ readonly value: CircleAgentEvalFixture }>) =>
  Array.map(entries, ({ value }) => value);

export const readCircleAgentFixtures = (directory: string) =>
  readNumberedFixtureDirectories(directory, readCircleAgentFixture).pipe(Effect.map(unwrap));

export const readAllCircleAgentFixtures = (directory: string) =>
  readAllNumberedFixtureDirectories(directory, readCircleAgentFixture).pipe(Effect.map(unwrap));

export const circleAgentCorpusHash = (fixtures: ReadonlyArray<CircleAgentEvalFixture>) =>
  createHash("sha256").update(JSON.stringify(fixtures)).digest("hex");
