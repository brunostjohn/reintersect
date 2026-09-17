import type { MemoryEvalFixture } from "#evals/memory/extraction/types";
import { createHash } from "node:crypto";
import { Path } from "@effect/platform";
import { MemoryExtractionSourceSchema, projectMemorySource } from "@reintersect/agent-memory";
import { Array, Effect } from "effect";
import {
  EvalCorpusError,
  readAllNumberedFixtureDirectories,
  readJsonFixture,
  readNumberedFixtureDirectories,
} from "#evals/corpus";
import { MemoryEvalExpectationSchema } from "#evals/memory/extraction/assertionSupport";
import { memoryFixtureIssues } from "#evals/memory/extraction/fixtureChecks";
import { mapMemoryFixtureIdentifiers } from "#evals/memory/extraction/identifierMapping";
import { MemoryEvalGoldSchema } from "#evals/memory/judge/gold";

const FIXTURE_SUFFIX = /\.json$/u;

const readMemoryEvalFixture = Effect.fn("evals.memory.extraction.readFixture")(function* (
  fixtureDirectory: string,
  name: string,
) {
  const path = yield* Path.Path;

  const fixtureName = name.replace(FIXTURE_SUFFIX, "");
  const authored = yield* readJsonFixture(
    path.join(fixtureDirectory, "source.json"),
    MemoryExtractionSourceSchema,
  );
  const expectation = yield* readJsonFixture(
    path.join(fixtureDirectory, "expectation.json"),
    MemoryEvalExpectationSchema,
  );
  const gold = yield* readJsonFixture(
    path.join(fixtureDirectory, "gold.json"),
    MemoryEvalGoldSchema,
  );
  const fixture = {
    name: fixtureName,
    source: mapMemoryFixtureIdentifiers({ name: fixtureName, source: authored }),
    expectation,
    gold,
  } satisfies MemoryEvalFixture;

  yield* Effect.try({
    try: () => projectMemorySource(fixture.source),
    catch: (cause) =>
      new EvalCorpusError({ message: `${fixtureName}: handles do not resolve (${String(cause)})` }),
  });

  const issues = memoryFixtureIssues(fixture);

  return Array.isNonEmptyReadonlyArray(issues)
    ? yield* new EvalCorpusError({ message: `${fixtureName}: ${Array.join(issues, "; ")}` })
    : fixture;
});

export const readMemoryEvalFixtureDirectory = Effect.fn(
  "evals.memory.extraction.readFixtureDirectory",
)(function* (directory: string) {
  const path = yield* Path.Path;

  return yield* readMemoryEvalFixture(directory, `${path.basename(directory)}.json`);
});

const fixtureValues = <A>(fixtures: ReadonlyArray<{ readonly value: A }>) =>
  Array.map(fixtures, ({ value }) => value);

export const readMemoryEvalFixtures = Effect.fn("evals.memory.extraction.readFixtures")(
  (directory: string) =>
    readNumberedFixtureDirectories(directory, readMemoryEvalFixture).pipe(
      Effect.map(fixtureValues),
    ),
);

export const readAllMemoryEvalFixtures = Effect.fn("evals.memory.extraction.readAllFixtures")(
  (directory: string) =>
    readAllNumberedFixtureDirectories(directory, readMemoryEvalFixture).pipe(
      Effect.map(fixtureValues),
    ),
);

export const memoryEvalFixturesByName = (fixtures: ReadonlyArray<MemoryEvalFixture>) =>
  new Map(Array.map(fixtures, (fixture) => [fixture.name, fixture] as const));

export const memoryEvalCorpusHash = (fixtures: ReadonlyArray<MemoryEvalFixture>) =>
  createHash("sha256").update(JSON.stringify(fixtures)).digest("hex");
