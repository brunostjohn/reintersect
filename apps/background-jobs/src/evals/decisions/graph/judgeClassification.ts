import type { DecidedDecisionExtraction, DecisionExtraction } from "@reintersect/decisions";
import type { DecisionModelUsage } from "#decisions/modelUsage";
import type { GoldDecisionGraph } from "#evals/decisions/graph/gold";
import type { DecisionGraphScore } from "#evals/decisions/graph/score";
import { Array, Either, Option } from "effect";
import { combineDecisionModelUsage } from "#decisions/modelUsage";
import { summarizeGraphScores } from "#evals/decisions/graph/score";

export interface JudgeCandidate {
  fixture: string;
  gold: GoldDecisionGraph;
  predicted: DecidedDecisionExtraction;
}

export type JudgeUnscoredReason =
  | "missingResult"
  | "extractionFailed"
  | "invalidOutput"
  | "falseInsufficient";

export interface UnscoredJudgeFixture {
  readonly fixture: string;
  readonly reason: JudgeUnscoredReason;
}

export interface JudgeFixtureClassification {
  readonly expectedFixtures: readonly string[];
  readonly candidates: readonly JudgeCandidate[];
  readonly unscored: readonly UnscoredJudgeFixture[];
}

interface StoredResult {
  readonly fixture: string;
  readonly status: "completed" | "invalid" | "failed";
  readonly extraction?: DecisionExtraction | undefined;
}

interface ClassifyExpectedFixtureOptions {
  readonly fixture: string;
  readonly gold: GoldDecisionGraph;
  readonly result: StoredResult | undefined;
}

const classifyExpectedFixture = ({
  fixture,
  gold,
  result,
}: ClassifyExpectedFixtureOptions): Either.Either<JudgeCandidate, UnscoredJudgeFixture> => {
  if (result === undefined) {
    return Either.left({ fixture, reason: "missingResult" });
  }
  if (result.status === "failed") {
    return Either.left({ fixture, reason: "extractionFailed" });
  }
  if (result.status === "invalid") {
    return Either.left({ fixture, reason: "invalidOutput" });
  }

  const { extraction } = result;

  return extraction !== undefined && extraction.outcome === "decided"
    ? Either.right({ fixture, gold, predicted: extraction })
    : Either.left({ fixture, reason: "falseInsufficient" });
};

export interface ClassifyJudgeFixturesOptions<A extends StoredResult> {
  readonly results: readonly A[];
  readonly goldGraphs: Record<string, GoldDecisionGraph>;
  readonly expectedFixtureNames?: readonly string[] | undefined;
}

export const classifyJudgeFixtures = <A extends StoredResult>({
  results,
  goldGraphs,
  expectedFixtureNames,
}: ClassifyJudgeFixturesOptions<A>): JudgeFixtureClassification => {
  const names = expectedFixtureNames ?? Array.map(results, (result) => result.fixture);
  const expectedFixtures = Array.filter(
    Array.dedupe(names),
    (name) => goldGraphs[name] !== undefined,
  );
  const classified = Array.filterMap(expectedFixtures, (fixture) =>
    Option.map(Option.fromNullable(goldGraphs[fixture]), (gold) =>
      classifyExpectedFixture({
        fixture,
        gold,
        result: Option.getOrUndefined(
          Array.findFirst(results, (result) => result.fixture === fixture),
        ),
      }),
    ),
  );
  const [unscored, candidates] = Array.separate(classified);

  return { expectedFixtures, candidates, unscored };
};

export interface ScoredJudgeResult {
  readonly status: "scored";
  readonly judgeModel: string;
  readonly judgePromptVersion: string;
  readonly judgeReasoningEffort: string;
  readonly judgeAttempts: number;
  readonly judgeUnaccountedUsageCalls: number;
  readonly judgeUsage: DecisionModelUsage;
  readonly score: DecisionGraphScore;
}

export interface FailedJudgeResult {
  readonly status: "judgeFailed";
  readonly judgeAttempts: number;
  readonly judgeUnaccountedUsageCalls: number;
  readonly judgeUsage: DecisionModelUsage;
}

export const summarizeJudgeResults = (
  classification: JudgeFixtureClassification,
  results: readonly (ScoredJudgeResult | FailedJudgeResult)[],
) => {
  const scored = Array.filterMap(results, (result) =>
    result.status === "scored" ? Option.some(result) : Option.none(),
  );
  const scores = Array.map(scored, (item) => item.score);
  const equivalentCount = Array.filter(scores, (score) => score.decisionEquivalent).length;
  const expectedCount = classification.expectedFixtures.length;
  const unscoredCount = (reason: JudgeUnscoredReason) =>
    Array.filter(classification.unscored, (item) => item.reason === reason).length;

  return {
    expectedFixtures: expectedCount,
    candidates: classification.candidates.length,
    judgeFailures: Array.filter(results, (result) => result.status === "judgeFailed").length,
    missingResults: unscoredCount("missingResult"),
    extractionFailures: unscoredCount("extractionFailed"),
    invalidOutputs: unscoredCount("invalidOutput"),
    falseInsufficients: unscoredCount("falseInsufficient"),
    judgeAttempts: Array.reduce(results, 0, (total, result) => total + result.judgeAttempts),
    judgeUnaccountedUsageCalls: Array.reduce(
      results,
      0,
      (total, result) => total + result.judgeUnaccountedUsageCalls,
    ),
    decisionAccuracy: expectedCount === 0 ? 0 : equivalentCount / expectedCount,
    judgeModel: Option.getOrNull(Array.head(Array.map(scored, (item) => item.judgeModel))),
    judgePromptVersion: Option.getOrNull(
      Array.head(Array.map(scored, (item) => item.judgePromptVersion)),
    ),
    judgeReasoningEffort: Option.getOrNull(
      Array.head(Array.map(scored, (item) => item.judgeReasoningEffort)),
    ),
    ...summarizeGraphScores(scores),
    judgeUsage: combineDecisionModelUsage(Array.map(results, (item) => item.judgeUsage)),
  };
};
