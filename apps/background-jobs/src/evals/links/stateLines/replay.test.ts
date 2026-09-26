import { BunFileSystem, BunPath } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { readJsonFixture } from "#evals/corpus";
import { StateLineFixtureSchema } from "#evals/links/types";
import { defaultStateLineFixtureDirectory, replayStateLines, scoreStateLine } from "./replay";

const PlatformLive = Layer.mergeAll(BunFileSystem.layer, BunPath.layer);

const DRIFTED_LINE = { text: "Open", tone: "neutral", live: false, since: null } as const;

describe("state line replay", () => {
  it.effect("replays every reference line fixture exactly", () =>
    Effect.gen(function* () {
      const directory = yield* defaultStateLineFixtureDirectory;

      const report = yield* replayStateLines(directory);

      expect(report.summary.fixtures).toBeGreaterThanOrEqual(24);
      expect(report.summary.failed).toBe(0);
      expect(report.summary.expectedLines + report.summary.expectedNull).toBe(
        report.summary.fixtures,
      );
    }).pipe(Effect.provide(PlatformLive)),
  );

  it.effect("reports a line where the fixture expects none", () =>
    Effect.gen(function* () {
      const directory = yield* defaultStateLineFixtureDirectory;
      const fixture = yield* readJsonFixture(
        `${directory}/46-github-repository.json`,
        StateLineFixtureSchema,
      );

      expect(scoreStateLine(fixture)).toEqual([]);
      expect(scoreStateLine({ ...fixture, expected: DRIFTED_LINE })).toEqual([
        { field: "line", expected: DRIFTED_LINE, actual: null },
      ]);
    }).pipe(Effect.provide(PlatformLive)),
  );
});
