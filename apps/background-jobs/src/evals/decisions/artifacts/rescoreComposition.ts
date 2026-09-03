import type { DecidedDecisionExtraction } from "@reintersect/decisions";
import {
  DecisionCompositionContext,
  DecisionCompositionSchema,
  decodeDecisionComposition,
  prepareDecisionComposition,
} from "@reintersect/decisions";
import { Array, Effect, Either, Option, Schema } from "effect";
import { readJsonFixture } from "#evals/corpus";
import {
  duplicateFixtures,
  findStoredResult,
  firstDefined,
} from "#evals/decisions/artifacts/rescoreSupport";
import { scoreDecisionComposition } from "#evals/decisions/composition/assertions";
import { readDecisionCompositionFixtures } from "#evals/decisions/composition/corpus";
import { DECISION_COMPOSITION_RULER_VERSION } from "#evals/decisions/versions";

const StoredCompositionEvaluationSchema = Schema.Struct({
  passed: Schema.Number,
  total: Schema.Number,
  score: Schema.Number,
  critical: Schema.Number,
  minor: Schema.Number,
  prose: Schema.Number,
});

const StoredCompletedCompositionResultSchema = Schema.Struct({
  fixture: Schema.String,
  status: Schema.Literal("completed"),
  model: Schema.optional(Schema.String),
  promptVersion: Schema.optional(Schema.String),
  reasoningEffort: Schema.optional(Schema.String),
  composition: DecisionCompositionSchema,
  evaluation: StoredCompositionEvaluationSchema,
});

const StoredUnscoredCompositionResultSchema = Schema.Struct({
  fixture: Schema.String,
  status: Schema.Literal("invalid", "failed"),
});

const StoredCompositionRunSchema = Schema.Struct({
  summary: Schema.optional(
    Schema.Struct({
      model: Schema.optional(Schema.NullOr(Schema.String)),
      promptVersion: Schema.optional(Schema.NullOr(Schema.String)),
      reasoningEffort: Schema.optional(Schema.NullOr(Schema.String)),
      rulerVersion: Schema.optional(Schema.String),
    }),
  ),
  results: Schema.Array(
    Schema.Union(StoredCompletedCompositionResultSchema, StoredUnscoredCompositionResultSchema),
  ),
});

type StoredCompositionResult = (typeof StoredCompositionRunSchema.Type.results)[number];
type CompositionEvaluation = ReturnType<typeof scoreDecisionComposition>;
type CompositionScore = Pick<
  CompositionEvaluation,
  "critical" | "minor" | "passed" | "prose" | "score" | "total"
>;

interface RescoreCompositionOptions {
  readonly directory: string;
  readonly runPath: string;
}

interface RescoreFixtureOptions {
  readonly duplicate: boolean;
  readonly extraction: DecidedDecisionExtraction;
  readonly result: StoredCompositionResult;
}

interface RescoreCurrentFixtureOptions {
  readonly duplicateResults: readonly StoredCompositionResult[];
  readonly extraction: DecidedDecisionExtraction;
  readonly name: string;
  readonly results: readonly StoredCompositionResult[];
}

const summarize = (evaluations: readonly CompositionScore[], fixtureScores: readonly number[]) => {
  const passed = Array.reduce(evaluations, 0, (total, evaluation) => total + evaluation.passed);
  const assertions = Array.reduce(evaluations, 0, (total, evaluation) => total + evaluation.total);
  const failures = (select: (evaluation: CompositionScore) => number) =>
    Array.reduce(evaluations, 0, (total, evaluation) => total + select(evaluation));

  return {
    assertionsPassed: passed,
    assertionsTotal: assertions,
    score: assertions === 0 ? 0 : passed / assertions,
    macroScore:
      fixtureScores.length === 0
        ? 0
        : Array.reduce(fixtureScores, 0, (total, score) => total + score) / fixtureScores.length,
    criticalFailures: failures((evaluation) => evaluation.critical),
    minorFailures: failures((evaluation) => evaluation.minor),
    proseFailures: failures((evaluation) => evaluation.prose),
    criticalFreeFixtures: Array.filter(evaluations, (evaluation) => evaluation.critical === 0)
      .length,
  };
};

const rescoreFixture = Effect.fn("evals.decisions.rescoreComposition.fixture")(function* ({
  duplicate,
  extraction,
  result,
}: RescoreFixtureOptions) {
  if (duplicate) {
    return {
      fixture: result.fixture,
      status: "stale" as const,
      issues: [`${result.fixture}: duplicate composition result`],
    };
  }
  if (result.status !== "completed") {
    return {
      fixture: result.fixture,
      status: result.status,
      reason: `saved composition has status ${result.status}`,
    };
  }

  const prepared = yield* prepareDecisionComposition(extraction);
  const decoded = yield* decodeDecisionComposition({
    title: result.composition.title,
    summary: result.composition.summary,
    context: result.composition.context,
  }).pipe(Effect.provideService(DecisionCompositionContext, prepared), Effect.either);

  if (Either.isLeft(decoded)) {
    return {
      fixture: result.fixture,
      status: "stale" as const,
      issues: [`${result.fixture}: ${String(decoded.left)}`],
    };
  }

  const evaluation = scoreDecisionComposition(extraction, result.composition);

  return {
    fixture: result.fixture,
    status: "scored" as const,
    before: result.evaluation,
    after: evaluation,
    delta: {
      score: evaluation.score - result.evaluation.score,
      criticalFailures: evaluation.critical - result.evaluation.critical,
      minorFailures: evaluation.minor - result.evaluation.minor,
      proseFailures: evaluation.prose - result.evaluation.prose,
    },
  };
});

const rescoreCurrentFixture = Effect.fn("evals.decisions.rescoreComposition.currentFixture")(
  function* ({ duplicateResults, extraction, name, results }: RescoreCurrentFixtureOptions) {
    const stored = findStoredResult(results, name);

    if (Option.isNone(stored)) {
      return {
        fixture: name,
        status: "stale" as const,
        issues: [`${name}: current fixture has no saved composition result`],
      };
    }

    return yield* rescoreFixture({
      duplicate: Array.some(duplicateResults, (duplicate) => duplicate.fixture === name),
      extraction,
      result: stored.value,
    });
  },
);

export const rescoreDecisionComposition = Effect.fn("evals.decisions.rescoreComposition")(
  function* ({ directory, runPath }: RescoreCompositionOptions) {
    const run = yield* readJsonFixture(runPath, StoredCompositionRunSchema);
    const fixtures = yield* readDecisionCompositionFixtures(directory);
    const duplicateResults = duplicateFixtures(run.results);
    const completedResults = Array.filter(run.results, (result) => result.status === "completed");
    const currentFixtureNames = Array.map(fixtures, (fixture) => fixture.name);
    const artifactFixtureNames = Array.map(run.results, (result) => result.fixture);
    const results = yield* Effect.forEach(fixtures, ({ name, extraction }) =>
      rescoreCurrentFixture({
        duplicateResults,
        extraction,
        name,
        results: run.results,
      }),
    );
    const unexpectedResults = Array.filter(
      run.results,
      (result) => !Array.contains(currentFixtureNames, result.fixture),
    );
    const scored = Array.filter(results, (result) => result.status === "scored");
    const beforeEvaluations = Array.map(scored, (result) => result.before);
    const afterEvaluations = Array.map(scored, (result) => result.after);
    const beforeScores = Array.map(results, (result) =>
      result.status === "scored" ? result.before.score : 0,
    );
    const afterScores = Array.map(results, (result) =>
      result.status === "scored" ? result.after.score : 0,
    );
    const before = summarize(beforeEvaluations, beforeScores);
    const after = summarize(afterEvaluations, afterScores);

    return {
      mode: "rescore-compose" as const,
      sourceRunPath: runPath,
      sourceRulerVersion: run.summary?.rulerVersion ?? "legacy-unversioned",
      currentRulerVersion: DECISION_COMPOSITION_RULER_VERSION,
      comparisonBasis: "same saved compositions; no model calls",
      source: {
        model: firstDefined([
          run.summary?.model,
          ...Array.map(completedResults, (result) => result.model),
        ]),
        promptVersion: firstDefined([
          run.summary?.promptVersion,
          ...Array.map(completedResults, (result) => result.promptVersion),
        ]),
        reasoningEffort: firstDefined([
          run.summary?.reasoningEffort,
          ...Array.map(completedResults, (result) => result.reasoningEffort),
        ]),
      },
      diagnostic: {
        modelCalls: 0 as const,
        artifactFixtureNames,
        currentFixtureNames,
        unexpectedFixtures: Array.map(unexpectedResults, (result) => result.fixture),
        staleFixtures: Array.filter(results, (result) => result.status === "stale").length,
      },
      summary: {
        fixtures: fixtures.length,
        scored: scored.length,
        before,
        after,
        delta: {
          score: after.score - before.score,
          macroScore: after.macroScore - before.macroScore,
          criticalFailures: after.criticalFailures - before.criticalFailures,
          minorFailures: after.minorFailures - before.minorFailures,
          proseFailures: after.proseFailures - before.proseFailures,
        },
      },
      results: [
        ...results,
        ...Array.map(unexpectedResults, (result) => ({
          fixture: result.fixture,
          status: "stale" as const,
          issues: [`${result.fixture}: saved result has no current fixture`],
        })),
      ],
    };
  },
);
