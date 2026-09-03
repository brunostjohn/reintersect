import {
  type DecidedDecisionExtraction,
  DecisionCompositionContext,
  DecisionExtractionSchema,
  prepareDecisionComposition,
} from "@reintersect/decisions";
import { Array, Clock, Effect, Either, Option, pipe } from "effect";
import { attemptDecisionComposition } from "#decisions/compositionGeneration";
import { combineDecisionModelUsage } from "#decisions/modelUsage";
import {
  EvalCorpusError,
  evalCorpusConcurrency,
  readJsonFixture,
  readNumberedFixtures,
} from "#evals/corpus";
import { scoreDecisionComposition } from "#evals/decisions/composition/assertions";
import { mapCompositionFixtureIdentifiers } from "#evals/decisions/composition/identifierMapping";
import { DECISION_COMPOSITION_RULER_VERSION } from "#evals/decisions/versions";
import { withEvalCaseTrace } from "#evals/observability";

type EvaluatedComposition = ReturnType<typeof scoreDecisionComposition>;

const readDecidedExtraction = Effect.fn("evals.decisions.composition.readExtraction")(function* (
  path: string,
  name: string,
) {
  const extraction = yield* readJsonFixture(path, DecisionExtractionSchema);

  if (extraction.outcome === "insufficient") {
    return yield* new EvalCorpusError({
      message: `Composition fixture ${name} must be a decided extraction`,
    });
  }

  return extraction;
});

export const readDecisionCompositionFixtures = Effect.fn(
  "evals.decisions.composition.readFixtures",
)(function* (directory: string) {
  const fixtures = yield* readNumberedFixtures(directory, readDecidedExtraction);

  return Array.map(fixtures, ({ name, value }) => ({
    name,
    extraction: mapCompositionFixtureIdentifiers({ name, extraction: value }),
  }));
});

const evaluateFixture = Effect.fn("evals.decisions.composition.fixture")(function* (
  name: string,
  extraction: DecidedDecisionExtraction,
) {
  const startedAt = yield* Clock.currentTimeMillis;
  const prepared = prepareDecisionComposition(extraction);
  const attempted = yield* attemptDecisionComposition.pipe(
    Effect.provideService(DecisionCompositionContext, prepared),
    withEvalCaseTrace(name),
    Effect.either,
  );
  const completedAt = yield* Clock.currentTimeMillis;
  const elapsedMs = completedAt - startedAt;

  if (Either.isLeft(attempted)) {
    return {
      fixture: name,
      elapsedMs,
      status: "failed" as const,
      error: String(attempted.left),
    };
  }

  const generated = attempted.right;

  if (generated.status === "invalid") {
    return {
      fixture: name,
      elapsedMs,
      status: "invalid" as const,
      model: generated.model,
      promptVersion: generated.promptVersion,
      reasoningEffort: generated.reasoningEffort,
      usage: generated.usage,
      wire: generated.repair.wire,
      error: String(generated.repair.error),
    };
  }

  return {
    fixture: name,
    elapsedMs,
    status: "completed" as const,
    model: generated.model,
    promptVersion: generated.promptVersion,
    reasoningEffort: generated.reasoningEffort,
    usage: generated.usage,
    repaired: generated.repair !== null,
    composition: generated.composition,
    evaluation: scoreDecisionComposition(extraction, generated.composition),
  };
});

export const evaluateDecisionCompositionCorpus = Effect.fn("evals.decisions.composition.corpus")(
  function* (directory: string) {
    const fixtures = yield* readDecisionCompositionFixtures(directory);
    const concurrency = yield* evalCorpusConcurrency;
    const results = yield* Effect.forEach(
      fixtures,
      ({ name, extraction }) => evaluateFixture(name, extraction),
      { concurrency },
    );

    const completed = Array.filter(results, (result) => result.status === "completed");
    const passed = Array.reduce(completed, 0, (count, result) => count + result.evaluation.passed);
    const total = Array.reduce(completed, 0, (count, result) => count + result.evaluation.total);
    const fixtureScores = Array.map(results, (result) =>
      result.status === "completed" ? result.evaluation.score : 0,
    );
    const severityFailures = (select: (evaluation: EvaluatedComposition) => number) =>
      Array.reduce(completed, 0, (count, result) => count + select(result.evaluation));

    return {
      summary: {
        rulerVersion: DECISION_COMPOSITION_RULER_VERSION,
        fixtures: results.length,
        completed: completed.length,
        repaired: Array.filter(completed, (result) => result.repaired).length,
        invalid: Array.filter(results, (result) => result.status === "invalid").length,
        failed: Array.filter(results, (result) => result.status === "failed").length,
        criticalFailures: severityFailures((evaluation) => evaluation.critical),
        minorFailures: severityFailures((evaluation) => evaluation.minor),
        proseFailures: severityFailures((evaluation) => evaluation.prose),
        diagnostics: {
          plainMemberNameInText: severityFailures(
            (evaluation) => evaluation.diagnostics.plainMemberNameInText,
          ),
          quantitative: {
            claims: severityFailures((evaluation) => evaluation.diagnostics.quantitative.claims),
            supported: severityFailures(
              (evaluation) => evaluation.diagnostics.quantitative.supported,
            ),
            contradicted: severityFailures(
              (evaluation) => evaluation.diagnostics.quantitative.contradicted,
            ),
            inconclusive: severityFailures(
              (evaluation) => evaluation.diagnostics.quantitative.inconclusive,
            ),
          },
        },
        criticalFreeFixtures: Array.filter(completed, (result) => result.evaluation.critical === 0)
          .length,
        assertionsPassed: passed,
        assertionsTotal: total,
        score: total === 0 ? 0 : passed / total,
        macroScore:
          fixtureScores.length === 0
            ? 0
            : Array.reduce(fixtureScores, 0, (sum, score) => sum + score) / fixtureScores.length,
        model: pipe(
          Array.head(completed),
          Option.map((result) => result.model),
          Option.getOrNull,
        ),
        reasoningEffort: pipe(
          Array.head(completed),
          Option.map((result) => result.reasoningEffort),
          Option.getOrNull,
        ),
        promptVersion: pipe(
          Array.head(completed),
          Option.map((result) => result.promptVersion),
          Option.getOrNull,
        ),
        usage: combineDecisionModelUsage(
          Array.filterMap(results, (result) =>
            result.status === "failed" ? Option.none() : Option.some(result.usage),
          ),
        ),
        elapsedMs: Array.reduce(results, 0, (sum, result) => sum + result.elapsedMs),
      },
      results,
    };
  },
);
