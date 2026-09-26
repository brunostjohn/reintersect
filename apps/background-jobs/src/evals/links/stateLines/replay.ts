import { createRequire } from "node:module";
import { FileSystem, Path } from "@effect/platform";
import { stateLineOf } from "@reintersect/effect/referenceLines";
import { Array, Effect, Option, Order, pipe } from "effect";
import { readJsonFixture } from "#evals/corpus";
import { LinksEvalError, type StateLineFixture, StateLineFixtureSchema } from "#evals/links/types";

const STATE_LINE_FIELDS = ["text", "tone", "live", "since"] as const;

export const defaultStateLineFixtureDirectory = Effect.gen(function* () {
  const path = yield* Path.Path;

  const entry = createRequire(import.meta.url).resolve("@reintersect/effect/referenceLines");

  return path.join(path.dirname(entry), "fixtures");
});

const actualLineOf = ({ details, now }: StateLineFixture) =>
  Option.map(Option.fromNullable(stateLineOf(details, now)), (line) => ({
    ...line,
    since: line.since?.toISOString() ?? null,
  })).pipe(Option.getOrNull);

export const scoreStateLine = (fixture: StateLineFixture) => {
  const actual = actualLineOf(fixture);
  const { expected } = fixture;

  if (expected === null || actual === null) {
    return expected === actual ? [] : [{ field: "line", expected, actual }];
  }

  return Array.filterMap(STATE_LINE_FIELDS, (field) =>
    expected[field] === actual[field]
      ? Option.none()
      : Option.some({ field, expected: expected[field], actual: actual[field] }),
  );
};

export const replayStateLines = Effect.fn("evals.links.stateLines.replay")(function* (
  directory: string,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const names = pipe(
    yield* fileSystem.readDirectory(directory),
    Array.filter((name) => /^\d{2}-.+\.json$/.test(name)),
    Array.sort(Order.string),
  );
  if (names.length === 0) {
    return yield* new LinksEvalError({
      message: `No numbered state line fixtures in ${directory}`,
    });
  }

  const results = yield* Effect.forEach(names, (name) =>
    readJsonFixture(path.join(directory, name), StateLineFixtureSchema).pipe(
      Effect.map((fixture) => {
        const mismatches = scoreStateLine(fixture);

        return {
          fixture: name,
          expectsLine: fixture.expected !== null,
          passed: mismatches.length === 0,
          mismatches,
        };
      }),
    ),
  );
  const failed = Array.filter(results, ({ passed }) => !passed);

  return {
    mode: "state-lines-replay" as const,
    directory,
    diagnostic: { modelCalls: 0 as const },
    summary: {
      fixtures: results.length,
      expectedLines: Array.filter(results, ({ expectsLine }) => expectsLine).length,
      expectedNull: Array.filter(results, ({ expectsLine }) => !expectsLine).length,
      passed: results.length - failed.length,
      failed: failed.length,
    },
    results,
  };
});
