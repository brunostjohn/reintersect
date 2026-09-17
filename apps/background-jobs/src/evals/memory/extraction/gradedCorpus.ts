import type { MemoryEvalFixture } from "#evals/memory/extraction/types";
import type { MemoryJudgeScore, MemoryJudgeVerdicts } from "#evals/memory/judge/gold";
import type { MemoryExtractionResult } from "#evals/memory/pipeline/evaluate";
import type { MemoryEvalHalt } from "#evals/memory/runs/halt";
import type { MemoryEvalUsage } from "#evals/memory/runs/usage";
import type { MemoryModelRoute } from "#memory/types";
import { Array, Effect, Either, Option, pipe } from "effect";
import {
  evaluateMemoryExtractionFixtures,
  summarizeMemoryExtractionResults,
} from "#evals/memory/extraction/corpus";
import {
  memoryEvalFixturesByName,
  readMemoryEvalFixtures,
} from "#evals/memory/extraction/fixtureBundles";
import { requiredGoldMemories, scoreMemoryJudge } from "#evals/memory/judge/gold";
import { matchMemoryExtraction, memoryJudgeFailureDetails } from "#evals/memory/judge/semantic";
import { mean, sumOf } from "#evals/memory/runs/latency";
import { combineMemoryEvalUsage } from "#evals/memory/runs/usage";

const JUDGE_CONCURRENCY = 4;

export type GradedMemoryJudge =
  | {
      readonly status: "scored";
      readonly judgeModel: string;
      readonly judgePromptVersion: string;
      readonly judgeReasoningEffort: string;
      readonly judgeAttempts: number;
      readonly judgeUnaccountedUsageCalls: number;
      readonly judgeUsage: MemoryEvalUsage;
      readonly verdicts: MemoryJudgeVerdicts;
      readonly score: MemoryJudgeScore;
    }
  | {
      readonly status: "judgeFailed";
      readonly error: string;
      readonly judgeAttempts: number;
      readonly judgeUnaccountedUsageCalls: number;
      readonly judgeUsage: MemoryEvalUsage;
    }
  | { readonly status: "notJudged"; readonly reason: string };

interface JudgeMemoryResultOptions {
  readonly fixture: MemoryEvalFixture | undefined;
  readonly result: MemoryExtractionResult;
}

const judgeMemoryResult = Effect.fn("evals.memory.graded.judgeResult")(function* ({
  fixture,
  result,
}: JudgeMemoryResultOptions) {
  if (fixture === undefined) {
    return { status: "notJudged", reason: "the fixture is no longer in the corpus" } as const;
  }
  if (result.status !== "completed") {
    return { status: "notJudged", reason: "extraction did not complete" } as const;
  }
  if (
    Array.isEmptyReadonlyArray(fixture.gold.memories) &&
    Array.isEmptyReadonlyArray(result.produced)
  ) {
    return { status: "notJudged", reason: "there is nothing to align" } as const;
  }

  const judged = yield* Effect.either(
    matchMemoryExtraction({ fixture, produced: result.produced }),
  );

  return Either.match(judged, {
    onLeft: (error): GradedMemoryJudge => {
      const failure = memoryJudgeFailureDetails(error);

      return {
        status: "judgeFailed",
        error: failure.message,
        judgeAttempts: failure.attempts,
        judgeUnaccountedUsageCalls: failure.unaccountedUsageCalls,
        judgeUsage: failure.usage,
      };
    },
    onRight: (match): GradedMemoryJudge => ({
      status: "scored",
      judgeModel: match.model,
      judgePromptVersion: match.promptVersion,
      judgeReasoningEffort: match.reasoningEffort,
      judgeAttempts: match.attempts,
      judgeUnaccountedUsageCalls: match.unaccountedUsageCalls,
      judgeUsage: match.usage,
      verdicts: match.verdicts,
      score: scoreMemoryJudge({
        gold: fixture.gold,
        producedCount: result.produced.length,
        matches: match.verdicts.matches,
        extras: match.verdicts.extras,
      }),
    }),
  });
});

interface SummarizeMemoryJudgeOptions {
  readonly fixtures: ReadonlyArray<MemoryEvalFixture>;
  readonly judges: ReadonlyArray<GradedMemoryJudge>;
}

export const summarizeMemoryJudgeResults = ({ fixtures, judges }: SummarizeMemoryJudgeOptions) => {
  const scored = Array.filter(
    judges,
    (judge): judge is Extract<GradedMemoryJudge, { status: "scored" }> => judge.status === "scored",
  );
  const scores = Array.map(scored, (judge) => judge.score);
  const expectedGold = Array.reduce(
    fixtures,
    0,
    (total, fixture) => total + requiredGoldMemories(fixture.gold).length,
  );
  const credited = Array.reduce(
    scores,
    0,
    (total, score) => total + score.equivalent + score.partial / 2,
  );
  const meanOf = (read: (score: MemoryJudgeScore) => number) => mean(Array.map(scores, read)) ?? 0;
  const totalOf = (read: (score: MemoryJudgeScore) => number) => sumOf(scores, read);

  return {
    expectedGoldMemories: expectedGold,
    judgedFixtures: scored.length,
    judgeFailures: Array.filter(judges, (judge) => judge.status === "judgeFailed").length,
    notJudgedFixtures: Array.filter(judges, (judge) => judge.status === "notJudged").length,
    recall: expectedGold === 0 ? 0 : credited / expectedGold,
    judgedRecall: meanOf((score) => score.recall),
    judgedPrecision: meanOf((score) => score.precision),
    judgedF1: meanOf((score) => score.f1),
    equivalent: totalOf((score) => score.equivalent),
    partial: totalOf((score) => score.partial),
    missing: totalOf((score) => score.missing),
    acceptableExtras: totalOf((score) => score.acceptableExtras),
    noiseExtras: totalOf((score) => score.noiseExtras),
    wrongExtras: totalOf((score) => score.wrongExtras),
    judgeModel: Option.getOrNull(Option.map(Array.head(scored), (judge) => judge.judgeModel)),
    judgePromptVersion: Option.getOrNull(
      Option.map(Array.head(scored), (judge) => judge.judgePromptVersion),
    ),
    judgeReasoningEffort: Option.getOrNull(
      Option.map(Array.head(scored), (judge) => judge.judgeReasoningEffort),
    ),
    judgeUsage: combineMemoryEvalUsage(
      pipe(
        judges,
        Array.flatMap((judge) => (judge.status === "notJudged" ? [] : [judge.judgeUsage])),
      ),
    ),
  };
};

export interface EvaluateMemoryFixturesGradedOptions {
  readonly fixtures: ReadonlyArray<MemoryEvalFixture>;
  readonly route?: MemoryModelRoute;
  readonly halt?: MemoryEvalHalt;
}

export const evaluateMemoryExtractionFixturesGraded = Effect.fn("evals.memory.extraction.graded")(
  function* ({ fixtures, route, halt }: EvaluateMemoryFixturesGradedOptions) {
    const corpus = yield* evaluateMemoryExtractionFixtures({ fixtures, route, halt });
    const byName = memoryEvalFixturesByName(fixtures);
    const results = yield* Effect.forEach(
      corpus.results,
      (result) =>
        judgeMemoryResult({ fixture: byName.get(result.fixture), result }).pipe(
          Effect.map((judge) => ({ ...result, judge })),
        ),
      { concurrency: JUDGE_CONCURRENCY },
    );

    return {
      concurrency: corpus.concurrency,
      summary: {
        ...summarizeMemoryExtractionResults(corpus.results),
        judge: summarizeMemoryJudgeResults({
          fixtures,
          judges: Array.map(results, (result) => result.judge),
        }),
      },
      results,
    };
  },
);

export const evaluateMemoryExtractionCorpusGraded = Effect.fn(
  "evals.memory.extraction.gradedCorpus",
)((directory: string) =>
  readMemoryEvalFixtures(directory).pipe(
    Effect.flatMap((fixtures) => evaluateMemoryExtractionFixturesGraded({ fixtures })),
  ),
);
