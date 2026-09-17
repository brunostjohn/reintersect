import type { MemoryDropCounts } from "@reintersect/agent-memory";
import type { ProducedMemoryView } from "#evals/memory/extraction/assertionSupport";
import type { MemoryEvaluation } from "#evals/memory/extraction/assertions";
import type { MemoryEvalFixture } from "#evals/memory/extraction/types";
import type {
  MemoryEvalCallRecord,
  MemoryEvalRouteIntegrity,
} from "#evals/memory/pipeline/evaluate";
import type { MemoryEvalHalt } from "#evals/memory/runs/halt";
import type { MemoryEvalModelCallBudget } from "#evals/memory/runs/modelCallBudget";
import type { MemoryEvalUsage } from "#evals/memory/runs/usage";
import type { MemoryModelRoute, MemoryModelRouteKind } from "#memory/types";
import { EXTRACTION_PROMPT_VERSION } from "@reintersect/agent-memory";
import { Array, Effect, Option, pipe } from "effect";
import { readMemoryEvalFixtures } from "#evals/memory/extraction/fixtureBundles";
import { executeMemoryExtractionFixture } from "#evals/memory/pipeline/evaluate";
import { memoryEvalLatency, sumOf } from "#evals/memory/runs/latency";
import { makeMemoryEvalModelCallBudget } from "#evals/memory/runs/modelCallBudget";
import { combineMemoryEvalUsage } from "#evals/memory/runs/usage";
import { makeEvalProgress } from "#evals/progress";

export interface ExecuteMemoryExtractionFixturesOptions {
  readonly fixtures: ReadonlyArray<MemoryEvalFixture>;
  readonly budget: MemoryEvalModelCallBudget;
  readonly progressScope?: string;
  readonly route?: MemoryModelRoute;
  readonly halt?: MemoryEvalHalt;
}

const executeMemoryExtractionFixtures = Effect.fn("evals.memory.extraction.execute")(function* ({
  fixtures,
  budget,
  progressScope = "extract",
  route,
  halt,
}: ExecuteMemoryExtractionFixturesOptions) {
  const progress = yield* makeEvalProgress(progressScope, fixtures.length);

  return yield* Effect.forEach(
    fixtures,
    (fixture) => executeMemoryExtractionFixture({ fixture, budget, progress, route, halt }),
    { concurrency: budget.concurrency },
  );
});

const NO_DROPS: MemoryDropCounts = { secret: 0, invalid: 0, duplicate: 0, blockedByForget: 0 };

export interface MemoryScoredResult {
  readonly fixture: string;
  readonly critical: boolean;
  readonly status: "completed" | "failed";
  readonly elapsedMs: number;
  readonly model: string | null;
  readonly reasoningEffort: string | null;
  readonly repairAttempted: boolean;
  readonly usage: MemoryEvalUsage;
  readonly evaluation: MemoryEvaluation;
  readonly produced?: ReadonlyArray<ProducedMemoryView>;
  readonly dropped?: MemoryDropCounts;
  readonly route?: MemoryModelRouteKind;
  readonly provider?: string | null;
  readonly routeIntegrity?: MemoryEvalRouteIntegrity;
  readonly modelDurationMs?: number | null;
  readonly calls?: ReadonlyArray<MemoryEvalCallRecord>;
}

export const summarizeMemoryExtractionResults = (results: ReadonlyArray<MemoryScoredResult>) => {
  const completed = Array.filter(results, (result) => result.status === "completed");
  const protectedResults = Array.filter(results, (result) => result.critical);
  const passed = sumOf(results, (result) => result.evaluation.passed);
  const total = sumOf(results, (result) => result.evaluation.total);
  const criticalPassed = sumOf(results, (result) => result.evaluation.criticalPassed);
  const criticalTotal = sumOf(results, (result) => result.evaluation.criticalTotal);
  const firstCompleted = Array.head(completed);
  const callsOf = (result: MemoryScoredResult) =>
    result.calls ?? Array.empty<MemoryEvalCallRecord>();

  return {
    extractionPromptVersion: EXTRACTION_PROMPT_VERSION,
    extractionModel: Option.getOrNull(Option.map(firstCompleted, (result) => result.model)),
    extractionReasoningEffort: Option.getOrNull(
      Option.map(firstCompleted, (result) => result.reasoningEffort),
    ),
    extractionRoute: Option.getOrNull(Option.map(firstCompleted, (result) => result.route ?? null)),
    extractionProvider: Option.getOrNull(
      Option.map(firstCompleted, (result) => result.provider ?? null),
    ),
    fixtures: results.length,
    completed: completed.length,
    failed: Array.filter(results, (result) => result.status === "failed").length,
    fallbacks: Array.filter(results, (result) => result.routeIntegrity === "fallback").length,
    usageLimitFailures: Array.filter(results, (result) =>
      Array.some(callsOf(result), (record) => record.fallbackReason === "usage_limit"),
    ).length,
    repairAttempts: Array.filter(results, (result) => result.repairAttempted).length,
    recordedMemories: sumOf(completed, (result) => (result.produced ?? []).length),
    dropped: {
      secret: sumOf(completed, (result) => (result.dropped ?? NO_DROPS).secret),
      invalid: sumOf(completed, (result) => (result.dropped ?? NO_DROPS).invalid),
      duplicate: sumOf(completed, (result) => (result.dropped ?? NO_DROPS).duplicate),
      blockedByForget: sumOf(completed, (result) => (result.dropped ?? NO_DROPS).blockedByForget),
    },
    assertionsPassed: passed,
    assertionsTotal: total,
    score: total === 0 ? 0 : passed / total,
    criticalAssertionsPassed: criticalPassed,
    criticalAssertionsTotal: criticalTotal,
    criticalScore: criticalTotal === 0 ? 0 : criticalPassed / criticalTotal,
    fixturesPassed: Array.filter(results, (result) => result.evaluation.fixturePassed).length,
    protectedFixtures: protectedResults.length,
    protectedFixturesPassed: Array.filter(
      protectedResults,
      (result) => result.evaluation.fixturePassed,
    ).length,
    macroScore:
      results.length === 0
        ? 0
        : sumOf(results, (result) => result.evaluation.score) / results.length,
    elapsedMs: sumOf(results, (result) => result.elapsedMs),
    latency: memoryEvalLatency(
      Array.flatMap(completed, (result) =>
        Array.map(callsOf(result), (record) => record.durationMs),
      ),
    ),
    usage: combineMemoryEvalUsage(Array.map(results, (result) => result.usage)),
  };
};

export interface EvaluateMemoryExtractionFixturesOptions {
  readonly fixtures: ReadonlyArray<MemoryEvalFixture>;
  readonly route?: MemoryModelRoute;
  readonly halt?: MemoryEvalHalt;
}

export const evaluateMemoryExtractionFixtures = Effect.fn("evals.memory.extraction.fixtures")(
  function* ({ fixtures, route, halt }: EvaluateMemoryExtractionFixturesOptions) {
    const budget = yield* makeMemoryEvalModelCallBudget();
    const results = yield* executeMemoryExtractionFixtures({ fixtures, budget, route, halt });

    return {
      concurrency: budget.concurrency,
      summary: summarizeMemoryExtractionResults(results),
      results,
    };
  },
);

export const evaluateMemoryExtractionCorpus = Effect.fn("evals.memory.extraction.corpus")(
  (directory: string) =>
    readMemoryEvalFixtures(directory).pipe(
      Effect.flatMap((fixtures) => evaluateMemoryExtractionFixtures({ fixtures })),
    ),
);

export const memoryExtractionCorpusSummary = (directory: string) =>
  evaluateMemoryExtractionCorpus(directory).pipe(
    Effect.map((corpus) => ({
      summary: corpus.summary,
      results: Array.map(corpus.results, (result) =>
        result.status === "completed"
          ? {
              fixture: result.fixture,
              status: result.status,
              elapsedMs: result.elapsedMs,
              repaired: result.repairAttempted,
              recorded: result.produced.length,
              dropped: result.dropped,
              passed: result.evaluation.passed,
              total: result.evaluation.total,
              criticalPassed: result.evaluation.criticalPassed,
              criticalTotal: result.evaluation.criticalTotal,
              fixturePassed: result.evaluation.fixturePassed,
              failures: pipe(
                result.evaluation.scorers,
                Array.filter((scorer) => scorer.passed < scorer.total),
                Array.map((scorer) => ({
                  scorer: scorer.scorer,
                  critical: scorer.critical,
                  failures: scorer.failures,
                })),
              ),
            }
          : {
              fixture: result.fixture,
              status: result.status,
              elapsedMs: result.elapsedMs,
              error: result.error,
              passed: result.evaluation.passed,
              total: result.evaluation.total,
              criticalPassed: result.evaluation.criticalPassed,
              criticalTotal: result.evaluation.criticalTotal,
              fixturePassed: result.evaluation.fixturePassed,
            },
      ),
    })),
  );
