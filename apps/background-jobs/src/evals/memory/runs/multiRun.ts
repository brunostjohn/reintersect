import type { MemoryEvalFixture } from "#evals/memory/extraction/types";
import type { MemoryEvalHalt } from "#evals/memory/runs/halt";
import type { MemoryEvalLatency } from "#evals/memory/runs/latency";
import type { MemoryModelRoute } from "#memory/types";
import { Array, Effect, Option, pipe } from "effect";
import { readMemoryEvalFixtures } from "#evals/memory/extraction/fixtureBundles";
import { evaluateMemoryExtractionFixturesGraded } from "#evals/memory/extraction/gradedCorpus";
import { MEMORY_EVAL_NO_HALT } from "#evals/memory/runs/halt";
import { mean } from "#evals/memory/runs/latency";
import { combineMemoryEvalUsage } from "#evals/memory/runs/usage";

export const MEMORY_EVAL_BASELINE_RUNS = 3;

type GradedCorpus = Effect.Effect.Success<
  ReturnType<typeof evaluateMemoryExtractionFixturesGraded>
>;

interface MemoryCorpusRun {
  readonly run: number;
  readonly concurrency: number;
  readonly summary: GradedCorpus["summary"];
  readonly results: ReadonlyArray<GradedCorpus["results"][number]>;
}

const gradedCorpusRun = (run: number, corpus: GradedCorpus): MemoryCorpusRun => ({
  run,
  concurrency: corpus.concurrency,
  summary: corpus.summary,
  results: corpus.results,
});

const extremes = (values: ReadonlyArray<number>) => ({
  mean: mean(values) ?? 0,
  worst: values.length === 0 ? 0 : Math.min(...values),
  best: values.length === 0 ? 0 : Math.max(...values),
  spread: values.length === 0 ? 0 : Math.max(...values) - Math.min(...values),
});

const aggregateLatency = (runs: ReadonlyArray<MemoryCorpusRun>): MemoryEvalLatency => {
  const means = Array.filterMap(runs, (run) => Option.fromNullable(run.summary.latency.meanMs));
  const p95s = Array.filterMap(runs, (run) => Option.fromNullable(run.summary.latency.p95Ms));

  return {
    meanMs: mean(means),
    p95Ms: Array.isEmptyReadonlyArray(p95s) ? null : Math.max(...p95s),
  };
};

interface SummarizeMemoryCorpusRunsOptions {
  readonly fixtures: ReadonlyArray<MemoryEvalFixture>;
  readonly runs: ReadonlyArray<MemoryCorpusRun>;
}

export const summarizeMemoryCorpusRuns = ({ fixtures, runs }: SummarizeMemoryCorpusRunsOptions) => {
  const scores = extremes(Array.map(runs, (run) => run.summary.score));
  const criticalScores = extremes(Array.map(runs, (run) => run.summary.criticalScore));
  const recalls = extremes(Array.map(runs, (run) => run.summary.judge.recall));
  const judgedRecalls = extremes(Array.map(runs, (run) => run.summary.judge.judgedRecall));
  const precisions = extremes(Array.map(runs, (run) => run.summary.judge.judgedPrecision));
  const judgedF1s = extremes(Array.map(runs, (run) => run.summary.judge.judgedF1));
  const first = Array.head(runs);
  const resultsFor = (name: string) =>
    Array.flatMap(runs, (run) => Array.filter(run.results, (result) => result.fixture === name));
  const fixtureSummaries = Array.map(fixtures, (fixture) => {
    const results = resultsFor(fixture.name);
    const fixtureScores = Array.map(results, (result) => result.evaluation.score);

    return {
      fixture: fixture.name,
      critical: fixture.expectation.critical,
      runs: results.length,
      passes: Array.filter(results, (result) => result.evaluation.fixturePassed).length,
      alwaysPassed:
        results.length === runs.length &&
        Array.every(results, (result) => result.evaluation.fixturePassed),
      meanScore: extremes(fixtureScores).mean,
      worstScore: extremes(fixtureScores).worst,
      failed: Array.filter(results, (result) => result.status === "failed").length,
      repairAttempts: Array.filter(results, (result) => result.repairAttempted).length,
      failedScorers: pipe(
        results,
        Array.flatMap((result) =>
          pipe(
            result.evaluation.scorers,
            Array.filter((scorer) => scorer.passed < scorer.total),
            Array.map((scorer) => scorer.scorer),
          ),
        ),
        Array.dedupe,
      ),
    };
  });

  return {
    runCount: runs.length,
    concurrency: Option.getOrNull(Option.map(first, (run) => run.concurrency)),
    selectedFixtureNames: Array.map(fixtures, (fixture) => fixture.name),
    extractionPromptVersion: Option.getOrNull(
      Option.map(first, (run) => run.summary.extractionPromptVersion),
    ),
    extractionModel: Option.getOrNull(Option.map(first, (run) => run.summary.extractionModel)),
    extractionReasoningEffort: Option.getOrNull(
      Option.map(first, (run) => run.summary.extractionReasoningEffort),
    ),
    extractionRoute: Option.getOrNull(Option.map(first, (run) => run.summary.extractionRoute)),
    extractionProvider: Option.getOrNull(
      Option.map(first, (run) => run.summary.extractionProvider),
    ),
    judgeModel: Option.getOrNull(Option.map(first, (run) => run.summary.judge.judgeModel)),
    judgePromptVersion: Option.getOrNull(
      Option.map(first, (run) => run.summary.judge.judgePromptVersion),
    ),
    judgeReasoningEffort: Option.getOrNull(
      Option.map(first, (run) => run.summary.judge.judgeReasoningEffort),
    ),
    summary: {
      fixtures: fixtures.length,
      meanScore: scores.mean,
      worstRunScore: scores.worst,
      scoreSpread: scores.spread,
      meanCriticalScore: criticalScores.mean,
      worstRunCriticalScore: criticalScores.worst,
      fixturesAlwaysPassed: Array.filter(fixtureSummaries, (fixture) => fixture.alwaysPassed)
        .length,
      protectedFixturesAlwaysPassed: Array.filter(
        fixtureSummaries,
        (fixture) => fixture.critical && fixture.alwaysPassed,
      ).length,
      repairAttempts: Array.reduce(runs, 0, (total, run) => total + run.summary.repairAttempts),
      failed: Array.reduce(runs, 0, (total, run) => total + run.summary.failed),
      fallbacks: Array.reduce(runs, 0, (total, run) => total + run.summary.fallbacks),
      usageLimitFailures: Array.reduce(
        runs,
        0,
        (total, run) => total + run.summary.usageLimitFailures,
      ),
      droppedSecrets: Array.reduce(runs, 0, (total, run) => total + run.summary.dropped.secret),
      meanRecall: recalls.mean,
      worstRunRecall: recalls.worst,
      recallSpread: recalls.spread,
      meanJudgedRecall: judgedRecalls.mean,
      meanPrecision: precisions.mean,
      meanJudgedF1: judgedF1s.mean,
      worstRunJudgedF1: judgedF1s.worst,
      judgedF1Spread: judgedF1s.spread,
      judgeFailures: Array.reduce(runs, 0, (total, run) => total + run.summary.judge.judgeFailures),
      meanElapsedMs:
        runs.length === 0
          ? 0
          : Array.reduce(runs, 0, (total, run) => total + run.summary.elapsedMs) / runs.length,
      latency: aggregateLatency(runs),
      usage: combineMemoryEvalUsage(Array.map(runs, (run) => run.summary.usage)),
      judgeUsage: combineMemoryEvalUsage(Array.map(runs, (run) => run.summary.judge.judgeUsage)),
    },
    perRun: Array.map(runs, (run) => ({
      run: run.run,
      score: run.summary.score,
      criticalScore: run.summary.criticalScore,
      fixturesPassed: run.summary.fixturesPassed,
      failed: run.summary.failed,
      repairAttempts: run.summary.repairAttempts,
      recordedMemories: run.summary.recordedMemories,
      dropped: run.summary.dropped,
      recall: run.summary.judge.recall,
      judgedPrecision: run.summary.judge.judgedPrecision,
      judgeFailures: run.summary.judge.judgeFailures,
      usage: run.summary.usage,
      judgeUsage: run.summary.judge.judgeUsage,
    })),
    fixtures: fixtureSummaries,
  };
};

export interface MemoryFixtureRunsOptions {
  readonly fixtures: ReadonlyArray<MemoryEvalFixture>;
  readonly runs: number;
  readonly route?: MemoryModelRoute;
  readonly halt?: MemoryEvalHalt;
}

export const evaluateMemoryFixtureRuns = Effect.fn("evals.memory.multiRun")(function* ({
  fixtures,
  runs,
  route,
  halt = MEMORY_EVAL_NO_HALT,
}: MemoryFixtureRunsOptions) {
  const runOnce = (run: number) =>
    evaluateMemoryExtractionFixturesGraded({ fixtures, route, halt }).pipe(
      Effect.map((corpus) => gradedCorpusRun(run, corpus)),
    );
  const corpusRuns = yield* Effect.reduce(
    Array.range(1, runs),
    Array.empty<MemoryCorpusRun>(),
    (completed, run) =>
      halt.check.pipe(
        Effect.flatMap(
          Option.match({
            onSome: () => Effect.succeed(completed),
            onNone: () =>
              runOnce(run).pipe(Effect.map((corpusRun) => Array.append(completed, corpusRun))),
          }),
        ),
      ),
  );

  return {
    ...summarizeMemoryCorpusRuns({ fixtures, runs: corpusRuns }),
    runs: Array.map(corpusRuns, (corpusRun) => ({
      run: corpusRun.run,
      results: corpusRun.results,
    })),
  };
});

export interface MemoryCorpusRunsOptions {
  readonly directory: string;
  readonly runs: number;
}

export const evaluateMemoryCorpusRuns = Effect.fn("evals.memory.corpusRuns")(
  ({ directory, runs }: MemoryCorpusRunsOptions) =>
    readMemoryEvalFixtures(directory).pipe(
      Effect.flatMap((fixtures) => evaluateMemoryFixtureRuns({ fixtures, runs })),
      Effect.map(({ runs: completed, ...aggregate }) => aggregate),
    ),
);
