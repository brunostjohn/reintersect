import type { DecisionModelUsage } from "#decisions/modelUsage";
import type { evaluateDecisionCompositionCorpus } from "#evals/decisions/composition/corpus";
import type { evaluateDecisionExtractionFixtures } from "#evals/decisions/extraction/corpus";
import type { GraphIntegritySummary } from "#evals/decisions/graph/integrity";
import { EXTRACTION_PROMPT_VERSION } from "@reintersect/decisions";
import { Array, type Effect, Option, pipe } from "effect";
import { combineDecisionModelUsage } from "#decisions/modelUsage";

type ExtractionCorpus = Effect.Effect.Success<
  ReturnType<typeof evaluateDecisionExtractionFixtures>
>;
type CompositionCorpus = Effect.Effect.Success<
  ReturnType<typeof evaluateDecisionCompositionCorpus>
>;
type ExtractionCorpusRun = { run: number } & ExtractionCorpus;
type CompositionCorpusRun = { run: number } & CompositionCorpus;

export interface JudgedRun extends Record<string, unknown> {
  readonly run: number;
  readonly integrity?: GraphIntegritySummary | undefined;
  readonly judgeUsage?: DecisionModelUsage | undefined;
}

const mean = (values: readonly number[]) =>
  values.length === 0 ? 0 : Array.reduce(values, 0, (sum, value) => sum + value) / values.length;

const lowest = (values: readonly number[]) => (values.length === 0 ? 0 : Math.min(...values));

const failureMetricKeys = new Set([
  "extractionFailures",
  "falseInsufficients",
  "invalidOutputs",
  "judgeFailures",
  "missingResults",
]);

const worst = (key: string, values: readonly number[]) => {
  if (values.length === 0) {
    return 0;
  }

  return failureMetricKeys.has(key) ? Math.max(...values) : Math.min(...values);
};

const numericMetricKeys = (summary: JudgedRun) =>
  pipe(
    Object.keys(summary),
    Array.filter((key) => key !== "run" && typeof summary[key] === "number"),
  );

const integrityBuckets = ["critical", "coverage", "enrichment", "informational"] as const;

const summarizeIntegrityRuns = (gradedRuns: readonly JudgedRun[]) =>
  pipe(
    Array.filterMap(gradedRuns, (run) => Option.fromNullable(run.integrity)),
    Array.match({
      onEmpty: () => null,
      onNonEmpty: (runs) => ({
        runs: runs.length,
        criticalFreeRate: mean(Array.map(runs, (run) => run.criticalFreeRate)),
        worstFixtureCriticalCount: Math.max(
          ...Array.map(runs, (run) => run.worstFixtureCriticalCount),
        ),
        ...Object.fromEntries(
          Array.map(integrityBuckets, (bucket) => [
            bucket,
            Object.fromEntries(
              Array.map(Object.keys(runs[0][bucket]), (key) => [
                key,
                mean(Array.map(runs, (run) => run[bucket][key as never] as number)),
              ]),
            ),
          ]),
        ),
      }),
    }),
  );

export const summarizeGradedRuns = (gradedRuns: readonly JudgedRun[]) =>
  pipe(
    Array.head(gradedRuns),
    Option.map((first) => {
      const keys = numericMetricKeys(first);
      const across = (select: (key: string, values: readonly number[]) => number) =>
        Object.fromEntries(
          Array.map(keys, (key) => [
            key,
            select(
              key,
              Array.map(gradedRuns, (item) => item[key] as number),
            ),
          ]),
        );

      return {
        judgedRuns: gradedRuns.length,
        judgeModel: first.judgeModel ?? null,
        judgePromptVersion: first.judgePromptVersion ?? null,
        judgeReasoningEffort: first.judgeReasoningEffort ?? null,
        judgeUsage: combineDecisionModelUsage(
          Array.filterMap(gradedRuns, (run) => Option.fromNullable(run.judgeUsage)),
        ),
        integrity: summarizeIntegrityRuns(gradedRuns),
        mean: across((_key, values) => mean(values)),
        worst: across(worst),
        spread: Object.fromEntries(
          Array.map(keys, (key) => {
            const values = Array.map(gradedRuns, (item) => item[key] as number);

            return [key, Math.max(...values) - Math.min(...values)];
          }),
        ),
        perRun: Array.map(gradedRuns, (run) => ({
          run: run.run,
          ...Object.fromEntries(Array.map(numericMetricKeys(run), (key) => [key, run[key]])),
          judgeModel: run.judgeModel,
          judgePromptVersion: run.judgePromptVersion,
          judgeReasoningEffort: run.judgeReasoningEffort,
          judgeUsage: run.judgeUsage,
          integrity: run.integrity,
        })),
      };
    }),
    Option.getOrNull,
  );

export const summarizeExtractionCorpusRuns = (
  runs: number,
  corpusRuns: readonly ExtractionCorpusRun[],
  gradedRuns: readonly JudgedRun[],
) => {
  const fixtureNames = pipe(
    corpusRuns,
    Array.flatMap((corpus) => Array.map(corpus.results, (result) => result.fixture)),
    Array.dedupe,
  );
  const fixtures = Array.map(fixtureNames, (fixture) => {
    const results = pipe(
      corpusRuns,
      Array.flatMap((corpus) =>
        Array.filter(corpus.results, (result) => result.fixture === fixture),
      ),
    );
    const scores = Array.map(results, (result) => result.evaluation.score);
    const passes = Array.filter(results, (result) => result.evaluation.fixturePassed).length;
    const invalid = Array.filter(results, (result) => result.status === "invalid").length;
    const repairedCompletions = Array.filter(
      results,
      (result) => result.status === "completed" && result.repair !== null,
    ).length;

    return {
      fixture,
      runs: results.length,
      passes,
      alwaysPassed: passes === results.length,
      meanScore: mean(scores),
      worstScore: lowest(scores),
      repairAttempts: invalid + repairedCompletions,
      invalid,
      failed: Array.filter(results, (result) => result.status === "failed").length,
      failedAssertionLabels: pipe(
        results,
        Array.flatMap((result) =>
          "assertions" in result.evaluation
            ? Array.filterMap(result.evaluation.assertions, (item) =>
                item.passed ? Option.none<string>() : Option.some(item.label),
              )
            : Array.empty<string>(),
        ),
        Array.dedupe,
      ),
    };
  });
  const runSummaries = Array.map(corpusRuns, (corpus) => ({ run: corpus.run, ...corpus.summary }));
  const attempts = Array.reduce(runSummaries, 0, (count, summary) => count + summary.fixtures);
  const repairAttempts = Array.reduce(
    fixtures,
    0,
    (count, fixture) => count + fixture.repairAttempts,
  );

  return {
    summary: {
      runs,
      fixtures: fixtures.length,
      extractionPromptVersion: EXTRACTION_PROMPT_VERSION,
      extractionModel: pipe(
        Array.head(runSummaries),
        Option.map((summary) => summary.extractionModel),
        Option.getOrNull,
      ),
      extractionReasoningEffort: pipe(
        Array.head(runSummaries),
        Option.map((summary) => summary.extractionReasoningEffort),
        Option.getOrNull,
      ),
      graph: summarizeGradedRuns(gradedRuns),
      meanScore: mean(Array.map(runSummaries, (summary) => summary.macroScore)),
      worstRunScore: lowest(Array.map(runSummaries, (summary) => summary.macroScore)),
      meanCriticalScore: mean(Array.map(runSummaries, (summary) => summary.criticalScore)),
      worstRunCriticalScore: lowest(Array.map(runSummaries, (summary) => summary.criticalScore)),
      fixturesAlwaysPassed: Array.filter(fixtures, (fixture) => fixture.alwaysPassed).length,
      repairAttempts,
      repairRate: attempts === 0 ? 0 : repairAttempts / attempts,
      invalid: Array.reduce(runSummaries, 0, (count, summary) => count + summary.invalid),
      failed: Array.reduce(runSummaries, 0, (count, summary) => count + summary.failed),
      meanElapsedMs: mean(Array.map(runSummaries, (summary) => summary.elapsedMs)),
      usage: combineDecisionModelUsage(Array.map(runSummaries, (summary) => summary.usage)),
    },
    runSummaries,
    fixtures,
    extractionRuns: corpusRuns,
    results: pipe(
      Array.last(corpusRuns),
      Option.map((corpus) => corpus.results),
      Option.getOrElse(() => Array.empty<ExtractionCorpus["results"][number]>()),
    ),
  };
};

export const summarizeCompositionCorpusRuns = (
  runs: number,
  corpusRuns: readonly CompositionCorpusRun[],
) => {
  const fixtureNames = pipe(
    corpusRuns,
    Array.flatMap((corpus) => Array.map(corpus.results, (result) => result.fixture)),
    Array.dedupe,
  );
  const fixtures = Array.map(fixtureNames, (fixture) => {
    const results = pipe(
      corpusRuns,
      Array.flatMap((corpus) =>
        Array.filter(corpus.results, (result) => result.fixture === fixture),
      ),
    );
    const scores = Array.map(results, (result) =>
      result.status === "completed" ? result.evaluation.score : 0,
    );
    const invalid = Array.filter(results, (result) => result.status === "invalid").length;
    const repairedCompletions = Array.filter(
      results,
      (result) => result.status === "completed" && result.repair !== null,
    ).length;

    return {
      fixture,
      runs: results.length,
      meanScore: mean(scores),
      worstScore: lowest(scores),
      repairAttempts: invalid + repairedCompletions,
      invalid,
      failed: Array.filter(results, (result) => result.status === "failed").length,
    };
  });
  const runSummaries = Array.map(corpusRuns, (corpus) => ({ run: corpus.run, ...corpus.summary }));
  const attempts = Array.reduce(runSummaries, 0, (count, summary) => count + summary.fixtures);
  const repairAttempts = Array.reduce(
    fixtures,
    0,
    (count, fixture) => count + fixture.repairAttempts,
  );

  return {
    summary: {
      runs,
      fixtures: fixtures.length,
      model: pipe(
        Array.head(runSummaries),
        Option.map((summary) => summary.model),
        Option.getOrNull,
      ),
      reasoningEffort: pipe(
        Array.head(runSummaries),
        Option.map((summary) => summary.reasoningEffort),
        Option.getOrNull,
      ),
      promptVersion: pipe(
        Array.head(runSummaries),
        Option.map((summary) => summary.promptVersion),
        Option.getOrNull,
      ),
      rulerVersion: pipe(
        Array.head(runSummaries),
        Option.map((summary) => summary.rulerVersion),
        Option.getOrNull,
      ),
      meanScore: mean(Array.map(runSummaries, (summary) => summary.macroScore)),
      worstRunScore: lowest(Array.map(runSummaries, (summary) => summary.macroScore)),
      repairAttempts,
      repairRate: attempts === 0 ? 0 : repairAttempts / attempts,
      invalid: Array.reduce(runSummaries, 0, (count, summary) => count + summary.invalid),
      failed: Array.reduce(runSummaries, 0, (count, summary) => count + summary.failed),
      meanElapsedMs: mean(Array.map(runSummaries, (summary) => summary.elapsedMs)),
      usage: combineDecisionModelUsage(Array.map(runSummaries, (summary) => summary.usage)),
    },
    runSummaries,
    fixtures,
    results: pipe(
      Array.last(corpusRuns),
      Option.map((corpus) => corpus.results),
      Option.getOrElse(() => Array.empty<CompositionCorpus["results"][number]>()),
    ),
  };
};
