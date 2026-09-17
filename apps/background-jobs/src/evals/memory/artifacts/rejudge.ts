import type { StoredMemoryResult } from "#evals/memory/artifacts/storedRun";
import type { MemoryEvalFixture } from "#evals/memory/extraction/types";
import { Array, Effect, Either, Option } from "effect";
import { readJsonFixture } from "#evals/corpus";
import { findStoredResult, StoredMemoryRunSchema } from "#evals/memory/artifacts/storedRun";
import { producedMemoryViews } from "#evals/memory/extraction/assertionSupport";
import { readAllMemoryEvalFixtures } from "#evals/memory/extraction/fixtureBundles";
import { scoreMemoryJudge } from "#evals/memory/judge/gold";
import { matchMemoryExtraction, memoryJudgeFailureDetails } from "#evals/memory/judge/semantic";
import { decodeMemoryFixtureWire } from "#evals/memory/pipeline/evaluate";
import { combineMemoryEvalUsage } from "#evals/memory/runs/usage";

const REJUDGE_CONCURRENCY = 4;

interface RejudgeFixtureOptions {
  readonly fixture: MemoryEvalFixture;
  readonly stored: StoredMemoryResult | null;
}

const rejudgeFixture = Effect.fn("evals.memory.rejudge.fixture")(function* ({
  fixture,
  stored,
}: RejudgeFixtureOptions) {
  if (stored === null || stored.wire === undefined) {
    return {
      fixture: fixture.name,
      status: "notJudged" as const,
      reason: "the stored result has no replayable wire",
    };
  }

  const decoded = decodeMemoryFixtureWire({ fixture, wire: stored.wire });
  const produced = producedMemoryViews({ source: fixture.source, decoded });

  if (Array.isEmptyReadonlyArray(fixture.gold.memories) && Array.isEmptyReadonlyArray(produced)) {
    return {
      fixture: fixture.name,
      status: "notJudged" as const,
      reason: "there is nothing to align",
    };
  }

  const judged = yield* Effect.either(matchMemoryExtraction({ fixture, produced }));

  return Either.match(judged, {
    onLeft: (error) => {
      const failure = memoryJudgeFailureDetails(error);

      return {
        fixture: fixture.name,
        status: "judgeFailed" as const,
        error: failure.message,
        judgeAttempts: failure.attempts,
        judgeUsage: failure.usage,
      };
    },
    onRight: (match) => ({
      fixture: fixture.name,
      status: "scored" as const,
      judgeModel: match.model,
      judgePromptVersion: match.promptVersion,
      judgeReasoningEffort: match.reasoningEffort,
      judgeAttempts: match.attempts,
      judgeUnaccountedUsageCalls: match.unaccountedUsageCalls,
      judgeUsage: match.usage,
      verdicts: match.verdicts,
      score: scoreMemoryJudge({
        gold: fixture.gold,
        producedCount: produced.length,
        matches: match.verdicts.matches,
        extras: match.verdicts.extras,
      }),
    }),
  });
});

type RejudgedFixture = Effect.Effect.Success<ReturnType<typeof rejudgeFixture>>;
type ScoredRejudgedFixture = Extract<RejudgedFixture, { status: "scored" }>;

export interface RejudgeMemoryRunOptions {
  readonly runPath: string;
  readonly directory: string;
}

export const rejudgeMemoryExtractionRun = Effect.fn("evals.memory.rejudge")(function* ({
  runPath,
  directory,
}: RejudgeMemoryRunOptions) {
  const fixtures = yield* readAllMemoryEvalFixtures(directory);
  const run = yield* readJsonFixture(runPath, StoredMemoryRunSchema);
  const results = yield* Effect.forEach(
    fixtures,
    (fixture) =>
      rejudgeFixture({
        fixture,
        stored: Option.getOrNull(findStoredResult(run.results, fixture.name)),
      }),
    { concurrency: REJUDGE_CONCURRENCY },
  );
  const scored = Array.filter(
    results,
    (result): result is ScoredRejudgedFixture => result.status === "scored",
  );

  return {
    summary: {
      runPath,
      sourceExtractionPromptVersion: run.summary?.extractionPromptVersion ?? null,
      judgeModel: Option.getOrNull(Option.map(Array.head(scored), (result) => result.judgeModel)),
      judgePromptVersion: Option.getOrNull(
        Option.map(Array.head(scored), (result) => result.judgePromptVersion),
      ),
      judgeReasoningEffort: Option.getOrNull(
        Option.map(Array.head(scored), (result) => result.judgeReasoningEffort),
      ),
      fixtures: results.length,
      scoredFixtures: scored.length,
      judgeFailures: Array.filter(results, (result) => result.status === "judgeFailed").length,
      notJudgedFixtures: Array.filter(results, (result) => result.status === "notJudged").length,
      judgeUsage: combineMemoryEvalUsage(
        Array.flatMap(results, (result) =>
          result.status === "notJudged" ? [] : [result.judgeUsage],
        ),
      ),
    },
    results,
  };
});
