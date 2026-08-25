import type { DecidedDecisionExtraction } from "@reintersect/decisions";
import type { GoldDecisionGraph } from "#evals/decisions/graph/gold";
import { Array, Effect, Option } from "effect";
import { readJsonFixture } from "#evals/corpus";
import {
  duplicateFixtures,
  findStoredResult,
  firstDefined,
  type StoredExtractionResult,
  StoredExtractionRunSchema,
  type StoredRejudgeResult,
  StoredRejudgeSchema,
  validateStoredGraphMatches,
} from "#evals/decisions/artifacts/rescoreSupport";
import { readDecisionEvalGoldGraphs } from "#evals/decisions/extraction/fixtureBundles";
import {
  classifyJudgeFixtures,
  type JudgeUnscoredReason,
} from "#evals/decisions/graph/judgeClassification";
import { scoreDecisionGraph, summarizeGraphScores } from "#evals/decisions/graph/score";

interface RescoreGraphOptions {
  readonly runPath: string;
  readonly rejudgePath: string;
  readonly directory: string;
}

interface ClassifyFixtureOptions {
  readonly result: StoredExtractionResult;
  readonly rejudgeResult: StoredRejudgeResult | null;
  readonly gold: GoldDecisionGraph | undefined;
  readonly duplicateRun: boolean;
  readonly duplicateRejudge: boolean;
}

interface ClassifyScoredFixtureOptions {
  readonly result: StoredExtractionResult;
  readonly predicted: DecidedDecisionExtraction;
  readonly rejudgeResult: StoredRejudgeResult;
  readonly gold: GoldDecisionGraph | undefined;
}

const classifyDuplicateFixture = ({
  result,
  duplicateRun,
  duplicateRejudge,
}: ClassifyFixtureOptions) => ({
  fixture: result.fixture,
  status: "stale" as const,
  issues: [
    ...(duplicateRun ? [`${result.fixture}: duplicate extraction result`] : []),
    ...(duplicateRejudge ? [`${result.fixture}: duplicate rejudge result`] : []),
  ],
});

const classifyScoredFixture = ({
  result,
  predicted,
  rejudgeResult,
  gold,
}: ClassifyScoredFixtureOptions) => {
  const { matches } = rejudgeResult;
  if (gold === undefined || matches === undefined) {
    return {
      fixture: result.fixture,
      status: "stale" as const,
      issues: [
        ...(gold === undefined ? [`${result.fixture}: current gold graph is missing`] : []),
        ...(matches === undefined
          ? [`${result.fixture}: scored rejudge result has no matches`]
          : []),
      ],
    };
  }

  const issues = validateStoredGraphMatches({ gold, predicted, matches });
  return issues.length > 0
    ? { fixture: result.fixture, status: "stale" as const, issues }
    : {
        fixture: result.fixture,
        status: "scored" as const,
        score: scoreDecisionGraph({ gold, predicted, matches }),
      };
};

const classifyFixture = (options: ClassifyFixtureOptions) => {
  const { result, rejudgeResult, duplicateRun, duplicateRejudge } = options;
  if (duplicateRun || duplicateRejudge) {
    return classifyDuplicateFixture(options);
  }
  if (result.status !== "completed" || result.extraction?.outcome !== "decided") {
    return {
      fixture: result.fixture,
      status: "notDecided" as const,
      reason: "saved extraction has no completed decided prediction",
    };
  }
  if (rejudgeResult === null) {
    return {
      fixture: result.fixture,
      status: "unjudged" as const,
      reason: "no stored semantic match result",
    };
  }
  if (rejudgeResult.status === "judgeFailed") {
    return {
      fixture: result.fixture,
      status: "judgeFailed" as const,
      error: rejudgeResult.error ?? "stored judge failure",
    };
  }
  return classifyScoredFixture({
    result,
    predicted: result.extraction,
    rejudgeResult,
    gold: options.gold,
  });
};

export const rescoreDecisionGraph = Effect.fn("evals.decisions.rescoreGraph")(function* ({
  runPath,
  rejudgePath,
  directory,
}: RescoreGraphOptions) {
  const run = yield* readJsonFixture(runPath, StoredExtractionRunSchema);
  const rejudge = yield* readJsonFixture(rejudgePath, StoredRejudgeSchema);
  const goldGraphs = yield* readDecisionEvalGoldGraphs(directory);
  const runFixtureNames = Array.map(run.results, (result) => result.fixture);
  const selectedFixtureNames = run.selectedFixtureNames ?? runFixtureNames;
  const selectedRunResults = Array.filter(run.results, (result) =>
    Array.contains(selectedFixtureNames, result.fixture),
  );
  const unexpectedRunResults = Array.filter(
    run.results,
    (result) => !Array.contains(selectedFixtureNames, result.fixture),
  );
  const rejudgeFixtureNames = Array.map(rejudge.results, (result) => result.fixture);
  const duplicateRunResults = duplicateFixtures(run.results);
  const duplicateRejudgeResults = duplicateFixtures(rejudge.results);
  const staleRejudgeFixtures = Array.filter(
    rejudge.results,
    (result) => !Array.some(run.results, (runResult) => runResult.fixture === result.fixture),
  );

  const fixtureResults = Array.map(selectedRunResults, (result) =>
    classifyFixture({
      result,
      rejudgeResult: Option.getOrNull(findStoredResult(rejudge.results, result.fixture)),
      gold: goldGraphs[result.fixture],
      duplicateRun: Array.some(
        duplicateRunResults,
        (duplicate) => duplicate.fixture === result.fixture,
      ),
      duplicateRejudge: Array.some(
        duplicateRejudgeResults,
        (duplicate) => duplicate.fixture === result.fixture,
      ),
    }),
  );

  const staleRejudgeResults = Array.map(staleRejudgeFixtures, (result) => ({
    fixture: result.fixture,
    status: "stale" as const,
    issues: [`${result.fixture}: rejudge result has no matching extraction result`],
  }));
  const unexpectedRunFixtureResults = Array.map(unexpectedRunResults, (result) => ({
    fixture: result.fixture,
    status: "stale" as const,
    issues: [`${result.fixture}: extraction result is outside the stored selected fixture set`],
  }));
  const results = [...fixtureResults, ...unexpectedRunFixtureResults, ...staleRejudgeResults];
  const scores = Array.filterMap(fixtureResults, (result) =>
    result.status === "scored" ? Option.some(result.score) : Option.none(),
  );
  const classification = classifyJudgeFixtures({
    results: selectedRunResults,
    goldGraphs,
    expectedFixtureNames: selectedFixtureNames,
  });
  const expectedCount = classification.expectedFixtures.length;
  const equivalentCount = Array.filter(scores, (score) => score.decisionEquivalent).length;
  const unscoredCount = (reason: JudgeUnscoredReason) =>
    Array.filter(classification.unscored, (item) => item.reason === reason).length;
  const completedExtractionResults = Array.filter(
    run.results,
    (result) => result.status === "completed",
  );
  const scoredRejudgeResults = Array.filter(
    rejudge.results,
    (result) => result.status === "scored",
  );
  const sourceExtractionModel = firstDefined([
    run.extractionModel,
    run.summary?.extractionModel,
    ...Array.map(completedExtractionResults, (result) => result.model),
  ]);
  const sourceExtractionReasoningEffort = firstDefined([
    run.extractionReasoningEffort,
    run.summary?.extractionReasoningEffort,
    ...Array.map(completedExtractionResults, (result) => result.reasoningEffort),
  ]);
  const sourceJudgeModel = firstDefined([
    rejudge.summary?.judgeModel,
    ...Array.map(scoredRejudgeResults, (result) => result.judgeModel),
  ]);
  const sourceJudgePromptVersion = firstDefined([
    rejudge.summary?.judgePromptVersion,
    ...Array.map(scoredRejudgeResults, (result) => result.judgePromptVersion),
  ]);
  const sourceJudgeReasoningEffort = firstDefined([
    rejudge.summary?.judgeReasoningEffort,
    ...Array.map(scoredRejudgeResults, (result) => result.judgeReasoningEffort),
  ]);
  const staleFixtures = Array.filter(results, (result) => result.status === "stale");
  const missingFromRejudge = Array.filter(
    selectedRunResults,
    (result) =>
      result.status === "completed" &&
      result.extraction?.outcome === "decided" &&
      goldGraphs[result.fixture] !== undefined &&
      !Array.some(rejudgeFixtureNames, (fixture) => fixture === result.fixture),
  );

  return {
    mode: "rescore-graph" as const,
    profile: run.profile ?? null,
    sourceRunPath: runPath,
    sourceRejudgePath: rejudgePath,
    sourceExtractionPromptVersion:
      run.extractionPromptVersion ?? run.summary?.extractionPromptVersion ?? null,
    sourceExtractionModel,
    sourceExtractionReasoningEffort,
    sourceJudgePromptVersion,
    sourceJudgeModel,
    sourceJudgeReasoningEffort,
    alignmentBasis: "stored semantic matches; not revalidated",
    diagnostic: {
      modelCalls: 0 as const,
      semanticAlignmentsRevalidated: false as const,
    },
    currentFixtureNames: Object.keys(goldGraphs),
    selectedFixtureNames,
    rejudgeFixtureNames,
    fixtureMismatches: {
      missingFromRejudge: Array.map(missingFromRejudge, (result) => result.fixture),
      missingFromRun: Array.map(staleRejudgeFixtures, (result) => result.fixture),
      unexpectedInRun: Array.map(unexpectedRunResults, (result) => result.fixture),
    },
    summary: {
      ...summarizeGraphScores(scores),
      mode: "rescore-graph" as const,
      profile: run.profile ?? null,
      expectedFixtures: expectedCount,
      decisionAccuracy: expectedCount === 0 ? 0 : equivalentCount / expectedCount,
      missingResults: unscoredCount("missingResult"),
      extractionFailures: unscoredCount("extractionFailed"),
      invalidOutputs: unscoredCount("invalidOutput"),
      falseInsufficients: unscoredCount("falseInsufficient"),
      staleFixtures: staleFixtures.length,
      unjudgedFixtures: Array.filter(results, (result) => result.status === "unjudged").length,
      judgeFailedFixtures: Array.filter(results, (result) => result.status === "judgeFailed")
        .length,
      notDecidedFixtures: Array.filter(results, (result) => result.status === "notDecided").length,
    },
    results,
  };
});

export type RescoreDecisionGraphResult = Effect.Effect.Success<
  ReturnType<typeof rescoreDecisionGraph>
>;
