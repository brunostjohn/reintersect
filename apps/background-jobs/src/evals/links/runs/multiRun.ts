import type { ContextFixtureResult } from "#evals/links/context/corpus";
import type { ContextGrading } from "#evals/links/context/run";
import type { LinkEvalCostCap } from "#evals/links/runs/costCap";
import type { ContextFixture } from "#evals/links/types";
import { Array, Effect, Option, pipe } from "effect";
import {
  readContextFixtures,
  selectContextFixtures,
  summarizeContextResults,
} from "#evals/links/context/corpus";
import {
  contextRunIdentity,
  executeContextFixtures,
  finishContextRun,
  judgeGrading,
} from "#evals/links/context/run";
import { combineLinkEvalUsage } from "#evals/links/runs/budget";
import { linkEvalCostCapUsd, makeLinkEvalCostCap } from "#evals/links/runs/costCap";

export const LINK_CONTEXT_MAX_RUNS = 5;

export const LINK_CONTEXT_BASELINE_RUNS = 3;

interface ContextCorpusRun {
  readonly run: number;
  readonly results: ReadonlyArray<ContextFixtureResult>;
  readonly skipped: ReadonlyArray<string>;
  readonly summary: ReturnType<typeof summarizeContextResults>;
}

const extremes = (values: ReadonlyArray<number>) =>
  Array.match(values, {
    onEmpty: () => ({ mean: 0, worst: 0, spread: 0 }),
    onNonEmpty: (present) => ({
      mean: Array.reduce(present, 0, (total, value) => total + value) / present.length,
      worst: Math.min(...present),
      spread: Math.max(...present) - Math.min(...present),
    }),
  });

const rate = (passed: number, total: number) => (total === 0 ? 0 : passed / total);

interface SummarizeContextRunsOptions {
  readonly fixtures: ReadonlyArray<ContextFixture>;
  readonly runs: ReadonlyArray<ContextCorpusRun>;
}

export const summarizeContextRuns = ({ fixtures, runs }: SummarizeContextRunsOptions) => {
  const across = (read: (run: ContextCorpusRun) => number) => extremes(Array.map(runs, read));
  const sum = (read: (run: ContextCorpusRun) => number) =>
    Array.reduce(runs, 0, (total, run) => total + read(run));
  const fixtureSummaries = Array.map(fixtures, (fixture) => {
    const results = Array.flatMap(runs, (run) =>
      Array.filter(run.results, (result) => result.fixture === fixture.name),
    );
    const passes = Array.filter(results, ({ evaluation }) => evaluation.fixturePassed).length;

    return {
      fixture: fixture.name,
      critical: fixture.expectation.critical,
      expected: fixture.expectation.decision,
      runs: results.length,
      passes,
      alwaysPassed: results.length === runs.length && passes === runs.length,
      producedLines: Array.filter(results, ({ line }) => line !== null).length,
      failed: Array.filter(results, ({ completed }) => !completed).length,
      failedScorers: pipe(
        results,
        Array.flatMap(({ evaluation }) =>
          Array.filterMap(evaluation.scorers, ({ passed, scorer }) =>
            passed ? Option.none() : Option.some(scorer),
          ),
        ),
        Array.dedupe,
      ),
    };
  });

  return {
    runCount: runs.length,
    summary: {
      fixtures: fixtures.length,
      fixturePassRate: across(({ summary }) => rate(summary.fixturesPassed, fixtures.length)),
      criticalRate: across(({ summary }) => rate(summary.criticalPassed, summary.criticalTotal)),
      recall: across(({ summary }) => summary.judge.recall),
      precision: across(({ summary }) => summary.judge.precision),
      f1: across(({ summary }) => summary.judge.f1),
      plainRate: across(({ summary }) => summary.judge.plainRate),
      fixturesAlwaysPassed: Array.filter(fixtureSummaries, ({ alwaysPassed }) => alwaysPassed)
        .length,
      protectedFixturesAlwaysPassed: Array.filter(
        fixtureSummaries,
        ({ alwaysPassed, critical }) => critical && alwaysPassed,
      ).length,
      failed: sum(({ summary }) => summary.integrity.failed),
      skipped: sum(({ skipped }) => skipped.length),
      judgeFailures: sum(({ summary }) => summary.judge.integrity.judgeFailures),
      zeroUsageCalls: sum(({ summary }) => summary.integrity.zeroUsageCalls),
      usage: combineLinkEvalUsage(Array.map(runs, ({ summary }) => summary.usage)),
      judgeUsage: combineLinkEvalUsage(Array.map(runs, ({ summary }) => summary.judge.usage)),
    },
    perRun: Array.map(runs, ({ run, skipped, summary }) => ({
      run,
      fixturesPassed: summary.fixturesPassed,
      criticalPassed: summary.criticalPassed,
      criticalTotal: summary.criticalTotal,
      failed: summary.integrity.failed,
      skipped: skipped.length,
      recall: summary.judge.recall,
      precision: summary.judge.precision,
      f1: summary.judge.f1,
      plainRate: summary.judge.plainRate,
      judgeFailures: summary.judge.integrity.judgeFailures,
      latency: summary.latency,
      usage: summary.usage,
      judgeUsage: summary.judge.usage,
    })),
    fixtures: fixtureSummaries,
  };
};

export interface ExecuteContextRunsOptions<R> {
  readonly concurrency: number;
  readonly costCap: LinkEvalCostCap;
  readonly fixtures: ReadonlyArray<ContextFixture>;
  readonly grading: ContextGrading<R>;
  readonly runs: number;
}

export const executeContextRuns = Effect.fn("evals.links.context.runs")(function* <R>({
  concurrency,
  costCap,
  fixtures,
  grading,
  runs,
}: ExecuteContextRunsOptions<R>) {
  const completed = yield* Effect.forEach(Array.range(1, runs), (run) =>
    executeContextFixtures({
      concurrency,
      costCap,
      fixtures,
      grade: grading.grade,
      progressScope: `context-corpus-runs ${run}/${runs}`,
    }).pipe(
      Effect.map(
        ({ results, skipped }): ContextCorpusRun => ({
          run,
          results,
          skipped,
          summary: summarizeContextResults({ fixtures, results }),
        }),
      ),
    ),
  );

  return {
    ...summarizeContextRuns({ fixtures, runs: completed }),
    skipped: Array.flatMap(completed, ({ run, skipped }) =>
      Array.map(skipped, (fixture) => `run ${run}: ${fixture}`),
    ),
    runs: Array.map(completed, ({ results, run }) => ({ run, fixtures: results })),
  };
});

export interface RunContextCorpusRunsOptions {
  readonly codeRevision: string | null;
  readonly concurrency: number;
  readonly directory: string;
  readonly only?: ReadonlyArray<string>;
  readonly out: string;
  readonly runs: number;
}

export const runContextCorpusRuns = Effect.fn("evals.links.context.corpusRuns")(function* ({
  codeRevision,
  concurrency,
  directory,
  only = [],
  out,
  runs,
}: RunContextCorpusRunsOptions) {
  const grading = yield* judgeGrading;

  const fixtures = selectContextFixtures({
    fixtures: yield* readContextFixtures(directory),
    only,
  });
  const costCap = yield* makeLinkEvalCostCap(yield* linkEvalCostCapUsd);
  const identity = yield* contextRunIdentity({
    codeRevision,
    concurrency,
    fixtures,
    judge: grading.judge,
    runCount: runs,
  });
  const aggregate = yield* executeContextRuns({ concurrency, costCap, fixtures, grading, runs });
  const totals = yield* costCap.totals;

  return yield* finishContextRun({
    artifact: {
      mode: "context-corpus-runs" as const,
      identity,
      integrity: {
        failed: aggregate.summary.failed,
        judgeFailures: aggregate.summary.judgeFailures,
        zeroUsageCalls: aggregate.summary.zeroUsageCalls,
        skipped: aggregate.skipped,
        costCapUsd: costCap.capUsd,
        spentUsd: totals.costUsd,
      },
      ...aggregate,
    },
    costCap,
    out,
    skipped: aggregate.skipped,
  });
});
