import type { DecidedDecisionExtraction } from "@reintersect/decisions";
import { FileSystem } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { rescoreDecisionComposition } from "#evals/decisions/artifacts/rescoreComposition";
import { readDecisionCompositionFixtures } from "#evals/decisions/composition/corpus";
import { DECISION_COMPOSITION_RULER_VERSION } from "#evals/decisions/versions";

const FIXTURE_DIRECTORY = "src/evals/decisions/fixtures/composition";

const compositionFor = (extraction: DecidedDecisionExtraction, referenceId: string) => ({
  schemaVersion: "1" as const,
  title: "Current decision",
  summary: [
    {
      type: "text" as const,
      text: extraction.decision.statement,
      evidence: [{ type: "decision" as const, id: referenceId }],
    },
  ],
  context: [],
});

const storedEvaluation = {
  passed: 1,
  total: 1,
  score: 1,
  critical: 0,
  minor: 0,
  prose: 0,
};

const runRescore = Effect.fn("rescoreComposition.test.run")(function* (
  results: readonly unknown[],
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const root = yield* fileSystem.makeTempDirectoryScoped();
  const runPath = `${root}/run.json`;
  yield* fileSystem.writeFileString(
    runPath,
    JSON.stringify({
      summary: {
        model: "stored-model",
        promptVersion: "stored-prompt",
        reasoningEffort: "medium",
      },
      results,
    }),
  );

  return yield* rescoreDecisionComposition({ runPath, directory: FIXTURE_DIRECTORY });
});

describe("rescoreDecisionComposition", () => {
  it.scoped("rescores a saved composition without model calls", () =>
    Effect.gen(function* () {
      const [fixture] = yield* readDecisionCompositionFixtures(FIXTURE_DIRECTORY);
      if (fixture === undefined) {
        return expect.fail("composition fixture corpus is empty");
      }

      const result = yield* runRescore([
        {
          fixture: fixture.name,
          status: "completed",
          composition: compositionFor(fixture.extraction, fixture.extraction.decision.id),
          evaluation: storedEvaluation,
        },
      ]);

      expect(result.diagnostic.modelCalls).toBe(0);
      expect(result.currentRulerVersion).toBe(DECISION_COMPOSITION_RULER_VERSION);
      expect(result.summary.scored).toBe(1);
      expect(result.summary.before.macroScore).toBe(1 / result.summary.fixtures);
      expect(result.results[0]).toMatchObject({
        fixture: fixture.name,
        status: "scored",
      });
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped("marks changed references stale", () =>
    Effect.gen(function* () {
      const [fixture] = yield* readDecisionCompositionFixtures(FIXTURE_DIRECTORY);
      if (fixture === undefined) {
        return expect.fail("composition fixture corpus is empty");
      }

      const result = yield* runRescore([
        {
          fixture: fixture.name,
          status: "completed",
          composition: compositionFor(fixture.extraction, "removed-decision"),
          evaluation: storedEvaluation,
        },
      ]);

      expect(result.summary.scored).toBe(0);
      expect(result.results[0]).toMatchObject({ status: "stale" });
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped("keeps duplicate and invalid saved results visible", () =>
    Effect.gen(function* () {
      const [fixture, secondFixture] = yield* readDecisionCompositionFixtures(FIXTURE_DIRECTORY);
      if (fixture === undefined || secondFixture === undefined) {
        return expect.fail("composition fixture corpus needs two fixtures");
      }
      const completed = {
        fixture: fixture.name,
        status: "completed",
        composition: compositionFor(fixture.extraction, fixture.extraction.decision.id),
        evaluation: storedEvaluation,
      };

      const result = yield* runRescore([
        completed,
        completed,
        { fixture: secondFixture.name, status: "invalid" },
      ]);

      expect(result.summary.scored).toBe(0);
      expect(result.results[0]).toMatchObject({ status: "stale" });
      expect(result.results[1]).toMatchObject({ status: "invalid" });
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
