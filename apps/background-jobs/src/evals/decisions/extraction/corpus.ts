import type { DecisionEvalFixture } from "#evals/decisions/extraction/types";
import type { EvalProgress } from "#evals/progress";
import {
  DecisionExtractionContext,
  EXTRACTION_PROMPT_VERSION,
  prepareDecisionConversation,
  prepareDecisionExtraction,
} from "@reintersect/decisions";
import { Array, Clock, Effect, Either, Option, pipe } from "effect";
import { attemptDecisionExtraction } from "#decisions/extractionGeneration";
import { combineDecisionModelUsage } from "#decisions/modelUsage";
import {
  countCriticalDecisionEvalAssertions,
  countDecisionEvalAssertions,
  type DecisionEvalExpectation,
  scoreDecisionExtraction,
} from "#evals/decisions/extraction/assertions";
import { readDecisionEvalFixtures } from "#evals/decisions/extraction/fixtureBundles";
import {
  type EvalModelCallBudget,
  makeEvalModelCallBudget,
} from "#evals/decisions/runs/modelCallBudget";
import { withEvalCaseTrace } from "#evals/observability";
import { makeEvalProgress } from "#evals/progress";

const failedEvaluation = (expectation: DecisionEvalExpectation) => ({
  passed: 0,
  total: countDecisionEvalAssertions(expectation),
  score: 0,
  criticalPassed: 0,
  criticalTotal: countCriticalDecisionEvalAssertions(expectation),
  fixturePassed: false,
});

export interface ExecuteDecisionExtractionFixtureOptions {
  readonly fixture: DecisionEvalFixture;
  readonly budget: EvalModelCallBudget;
  readonly progress: EvalProgress;
}

export const executeDecisionExtractionFixture = Effect.fn(
  "evals.decisions.extraction.executeFixture",
)(function* ({ fixture, budget, progress }: ExecuteDecisionExtractionFixtureOptions) {
  const { name, conversation, expectation } = fixture;
  const startedAt = yield* Clock.currentTimeMillis;
  const prepared = yield* prepareDecisionConversation(conversation);
  const extractionContext = prepareDecisionExtraction(prepared);
  const attempted = yield* budget
    .withPermit(
      attemptDecisionExtraction.pipe(
        Effect.provideService(DecisionExtractionContext, extractionContext),
        withEvalCaseTrace(name),
      ),
    )
    .pipe(Effect.either);

  yield* progress.step(name);
  const completedAt = yield* Clock.currentTimeMillis;

  return Either.match(attempted, {
    onLeft: (error) => ({
      fixture: name,
      elapsedMs: completedAt - startedAt,
      status: "failed" as const,
      error: String(error),
      evaluation: failedEvaluation(expectation),
    }),
    onRight: (result) =>
      result.status === "invalid"
        ? {
            fixture: name,
            elapsedMs: completedAt - startedAt,
            status: "invalid" as const,
            model: result.model,
            promptVersion: result.promptVersion,
            reasoningEffort: result.reasoningEffort,
            usage: result.usage,
            initialWire: result.initialWire,
            initialError: String(result.initialError),
            repair: {
              wire: result.repair.wire,
              error: String(result.repair.error),
            },
            evaluation: failedEvaluation(expectation),
          }
        : {
            fixture: name,
            elapsedMs: completedAt - startedAt,
            status: "completed" as const,
            model: result.model,
            promptVersion: result.promptVersion,
            reasoningEffort: result.reasoningEffort,
            usage: result.usage,
            initialWire: result.initialWire,
            repair: result.repair,
            extraction: result.extraction,
            evaluation: scoreDecisionExtraction(result.extraction, expectation),
          },
  });
});

export interface ExecuteDecisionExtractionFixturesOptions {
  readonly fixtures: ReadonlyArray<DecisionEvalFixture>;
  readonly budget: EvalModelCallBudget;
  readonly progressScope?: string;
}

export const executeDecisionExtractionFixtures = Effect.fn("evals.decisions.extraction.execute")(
  function* ({
    fixtures,
    budget,
    progressScope = "extract",
  }: ExecuteDecisionExtractionFixturesOptions) {
    const progress = yield* makeEvalProgress(progressScope, fixtures.length);

    return yield* Effect.forEach(
      fixtures,
      (fixture) => executeDecisionExtractionFixture({ fixture, budget, progress }),
      { concurrency: budget.concurrency },
    );
  },
);

type DecisionExtractionResults = Effect.Effect.Success<
  ReturnType<typeof executeDecisionExtractionFixtures>
>;

export const summarizeDecisionExtractionResults = (results: DecisionExtractionResults) => {
  const passed = Array.reduce(results, 0, (count, result) => count + result.evaluation.passed);
  const total = Array.reduce(results, 0, (count, result) => count + result.evaluation.total);
  const criticalPassed = Array.reduce(
    results,
    0,
    (count, result) => count + result.evaluation.criticalPassed,
  );
  const criticalTotal = Array.reduce(
    results,
    0,
    (count, result) => count + result.evaluation.criticalTotal,
  );
  const firstModelResult = pipe(
    results,
    Array.findFirst((result) => result.status !== "failed"),
  );

  return {
    extractionPromptVersion: EXTRACTION_PROMPT_VERSION,
    extractionModel: pipe(
      firstModelResult,
      Option.map((result) => result.model),
      Option.getOrNull,
    ),
    extractionReasoningEffort: pipe(
      firstModelResult,
      Option.map((result) => result.reasoningEffort),
      Option.getOrNull,
    ),
    fixtures: results.length,
    completed: Array.filter(results, (result) => result.status === "completed").length,
    invalid: Array.filter(results, (result) => result.status === "invalid").length,
    failed: Array.filter(results, (result) => result.status === "failed").length,
    assertionsPassed: passed,
    assertionsTotal: total,
    score: total === 0 ? 0 : passed / total,
    criticalAssertionsPassed: criticalPassed,
    criticalAssertionsTotal: criticalTotal,
    criticalScore: criticalTotal === 0 ? 0 : criticalPassed / criticalTotal,
    fixturesPassed: Array.filter(results, (result) => result.evaluation.fixturePassed).length,
    macroScore:
      results.length === 0
        ? 0
        : Array.reduce(results, 0, (score, result) => score + result.evaluation.score) /
          results.length,
    elapsedMs: Array.reduce(results, 0, (elapsed, result) => elapsed + result.elapsedMs),
    usage: combineDecisionModelUsage(
      pipe(
        results,
        Array.filterMap((result) =>
          result.status === "failed" ? Option.none() : Option.some(result.usage),
        ),
      ),
    ),
  };
};

export const evaluateDecisionExtractionFixtures = Effect.fn("evals.decisions.extraction.fixtures")(
  function* (fixtures: ReadonlyArray<DecisionEvalFixture>) {
    const budget = yield* makeEvalModelCallBudget();
    const results = yield* executeDecisionExtractionFixtures({ fixtures, budget });

    return { summary: summarizeDecisionExtractionResults(results), results };
  },
);

export const evaluateDecisionExtractionCorpus = Effect.fn("evals.decisions.extraction.corpus")(
  (directory: string) =>
    readDecisionEvalFixtures(directory).pipe(Effect.flatMap(evaluateDecisionExtractionFixtures)),
);
