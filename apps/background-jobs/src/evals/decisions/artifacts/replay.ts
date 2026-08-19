import {
  type DecisionConversation,
  type DecisionExtractionWire,
  decodeDecisionExtraction,
  EXTRACTION_PROMPT_VERSION,
} from "@reintersect/decisions";
import { Array, Effect, Either, Option } from "effect";
import { combineDecisionModelUsage } from "#decisions/modelUsage";
import { readJsonFixture } from "#evals/corpus";
import {
  type ReplayDecisionExtractionRun,
  type ReplayEvaluation,
  type ReplayResult,
  type StoredExtractionResult,
  StoredExtractionRunSchema,
} from "#evals/decisions/artifacts/replayArtifact";
import {
  selectReplayFixtures,
  sourceMetadata,
  sourcePromptVersions,
} from "#evals/decisions/artifacts/replaySupport";
import {
  countCriticalDecisionEvalAssertions,
  countDecisionEvalAssertions,
  type DecisionEvalExpectation,
  scoreDecisionExtraction,
} from "#evals/decisions/extraction/assertions";
import { readDecisionEvalFixtures } from "#evals/decisions/extraction/fixtureBundles";

const ZERO_USAGE = combineDecisionModelUsage([]);

const failedEvaluation = (expectation: DecisionEvalExpectation): ReplayEvaluation => ({
  passed: 0,
  total: countDecisionEvalAssertions(expectation),
  score: 0,
  criticalPassed: 0,
  criticalTotal: countCriticalDecisionEvalAssertions(expectation),
  fixturePassed: false,
});

interface SelectedWire {
  readonly wire: DecisionExtractionWire;
  readonly source: "initial" | "repair";
}

const selectWire = (result: StoredExtractionResult): Option.Option<SelectedWire> => {
  if (result.status === "completed" && result.repair !== undefined && result.repair !== null) {
    return Option.some({ wire: result.repair.wire, source: "repair" as const });
  }

  return Option.fromNullable(result.initialWire).pipe(
    Option.map((wire) => ({ wire, source: "initial" as const })),
  );
};

const replayResult = Effect.fn("evals.decisions.replayResult")(function* ({
  fixture,
  source,
  expectation,
  conversation,
}: {
  readonly fixture: string;
  readonly source: StoredExtractionResult;
  readonly expectation: DecisionEvalExpectation;
  readonly conversation: DecisionConversation;
}) {
  const selected = selectWire(source);
  if (Option.isNone(selected)) {
    return {
      fixture,
      status: "failed" as const,
      elapsedMs: 0 as const,
      model: source.model ?? null,
      promptVersion: EXTRACTION_PROMPT_VERSION,
      usage: ZERO_USAGE,
      evaluation: failedEvaluation(expectation),
      error: "Stored result has no replayable initial wire",
    } satisfies ReplayResult;
  }

  const decoded = yield* Effect.either(decodeDecisionExtraction(conversation, selected.value.wire));
  if (Either.isLeft(decoded)) {
    return {
      fixture,
      status: "invalid" as const,
      elapsedMs: 0 as const,
      model: source.model ?? null,
      promptVersion: EXTRACTION_PROMPT_VERSION,
      usage: ZERO_USAGE,
      evaluation: failedEvaluation(expectation),
      wireSource: selected.value.source,
      error: String(decoded.left),
    } satisfies ReplayResult;
  }

  return {
    fixture,
    status: "completed" as const,
    elapsedMs: 0 as const,
    model: source.model ?? null,
    promptVersion: EXTRACTION_PROMPT_VERSION,
    usage: ZERO_USAGE,
    evaluation: scoreDecisionExtraction(decoded.right, expectation),
    wireSource: selected.value.source,
    extraction: decoded.right,
  } satisfies ReplayResult;
});

const summarizeReplayResults = (results: readonly ReplayResult[]) => {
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

  return {
    extractionPromptVersion: EXTRACTION_PROMPT_VERSION,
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
    elapsedMs: 0,
    usage: ZERO_USAGE,
  };
};

interface ReplayOptions {
  readonly runPath: string;
  readonly directory: string;
}

export const replayDecisionExtractionRun = Effect.fn("evals.decisions.replay")(function* ({
  runPath,
  directory,
}: ReplayOptions) {
  const fixtures = yield* readDecisionEvalFixtures(directory);
  const run = yield* readJsonFixture(runPath, StoredExtractionRunSchema);
  const selected = selectReplayFixtures({ fixtures, run });
  const sourcePromptVersionValues = sourcePromptVersions(run);
  const promptVersionMismatch =
    sourcePromptVersionValues.length === 0 ||
    Array.some(sourcePromptVersionValues, (version) => version !== EXTRACTION_PROMPT_VERSION);
  const sourceByName = new Map(
    Array.map(run.results, (result) => [result.fixture, result] as const),
  );
  const duplicateNames = new Set(selected.duplicateInSource);
  const results = yield* Effect.forEach(selected.fixtures, (fixture) => {
    const source = sourceByName.get(fixture.name);
    if (source === undefined || duplicateNames.has(fixture.name)) {
      return Effect.succeed<ReplayResult>({
        fixture: fixture.name,
        status: "failed" as const,
        elapsedMs: 0 as const,
        model: source?.model ?? null,
        promptVersion: EXTRACTION_PROMPT_VERSION,
        usage: ZERO_USAGE,
        evaluation: failedEvaluation(fixture.expectation),
        error:
          source === undefined
            ? "Current fixture has no stored result"
            : "Current fixture has multiple stored results",
      } satisfies ReplayResult);
    }

    return replayResult({
      fixture: fixture.name,
      source,
      expectation: fixture.expectation,
      conversation: fixture.conversation,
    });
  });
  const metadata = sourceMetadata(run);

  return {
    mode: "replay" as const,
    sourceArtifactPath: runPath,
    source: {
      ...metadata,
    },
    current: {
      fixtureNames: selected.currentNames,
      extractionPromptVersion: EXTRACTION_PROMPT_VERSION,
    },
    mismatches: {
      fixtures: {
        missingInSource: selected.missingInSource,
        missingInCurrent: selected.missingInCurrent,
        extraInSource: selected.extraInSource,
        duplicateInSource: selected.duplicateInSource,
      },
      versions: {
        sourceExtractionPromptVersions: sourcePromptVersionValues,
        currentExtractionPromptVersion: EXTRACTION_PROMPT_VERSION,
        promptVersionMismatch,
      },
    },
    diagnostic: {
      modelCalls: 0 as const,
      fixtureSelectionComplete: selected.missingInCurrent.length === 0,
      validatesCurrentDecoder: true as const,
      validatesModelQuality: false as const,
      validatesSemanticGraphCorrectness: false as const,
    },
    summary: summarizeReplayResults(results),
    results,
  } satisfies ReplayDecisionExtractionRun;
});
