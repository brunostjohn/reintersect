import type { DecidedDecisionExtraction } from "@reintersect/decisions";
import type { DecisionModelUsage } from "#decisions/modelUsage";
import type { GoldDecisionGraph } from "#evals/decisions/graph/gold";
import type { DecisionGraphScore } from "#evals/decisions/graph/score";
import type { EvalProgress } from "#evals/progress";
import { Array, Effect, Either, Option } from "effect";
import { DECISION_MODEL_RETRY } from "#decisions/model";
import { combineDecisionModelUsage } from "#decisions/modelUsage";
import { JUDGE_PROMPT_VERSION, matchDecisionGraph } from "#evals/decisions/graph/judge";
import { scoreDecisionGraph, summarizeGraphScores } from "#evals/decisions/graph/score";
import {
  type EvalModelCallBudget,
  makeEvalModelCallBudget,
} from "#evals/decisions/runs/modelCallBudget";
import { makeEvalProgress } from "#evals/progress";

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
  readonly extraction?: { readonly outcome: string } | undefined;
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
    ? Either.right({ fixture, gold, predicted: extraction as unknown as DecidedDecisionExtraction })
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

export interface ExecuteJudgeCandidateOptions {
  readonly candidate: JudgeCandidate;
  readonly budget: EvalModelCallBudget;
  readonly progress: EvalProgress;
}

export const executeJudgeCandidate = Effect.fn("evals.decisions.judgeCandidate")(function* ({
  candidate,
  budget,
  progress,
}: ExecuteJudgeCandidateOptions) {
  const { fixture, gold, predicted } = candidate;
  const judged = yield* budget
    .withPermit(matchDecisionGraph({ gold, predicted }))
    .pipe(Effect.retry(DECISION_MODEL_RETRY), Effect.either);

  yield* progress.step(fixture);

  return Either.match(judged, {
    onLeft: (error) => ({ fixture, status: "judgeFailed" as const, error: String(error) }),
    onRight: (match) => ({
      fixture,
      status: "scored" as const,
      judgeModel: match.model,
      judgePromptVersion: match.promptVersion,
      judgeReasoningEffort: match.reasoningEffort,
      judgeUsage: match.usage,
      matches: match.matches,
      score: scoreDecisionGraph({ gold, predicted, matches: match.matches }),
    }),
  });
});

export interface ScoredJudgeResult {
  readonly status: "scored";
  readonly judgeModel: string;
  readonly judgeReasoningEffort: string;
  readonly judgeUsage: DecisionModelUsage;
  readonly score: DecisionGraphScore;
}

export interface FailedJudgeResult {
  readonly status: "judgeFailed";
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
    decisionAccuracy: expectedCount === 0 ? 0 : equivalentCount / expectedCount,
    judgeModel: Option.getOrNull(Array.head(Array.map(scored, (item) => item.judgeModel))),
    judgePromptVersion: JUDGE_PROMPT_VERSION,
    judgeReasoningEffort: Option.getOrNull(
      Array.head(Array.map(scored, (item) => item.judgeReasoningEffort)),
    ),
    ...summarizeGraphScores(scores),
    judgeUsage: combineDecisionModelUsage(Array.map(scored, (item) => item.judgeUsage)),
  };
};

export interface ExecuteJudgeCandidatesOptions {
  readonly classification: JudgeFixtureClassification;
  readonly budget: EvalModelCallBudget;
  readonly progressScope?: string;
}

export const executeJudgeCandidates = Effect.fn("evals.decisions.executeJudges")(function* ({
  classification,
  budget,
  progressScope = "judge",
}: ExecuteJudgeCandidatesOptions) {
  const { candidates } = classification;
  const progress = yield* makeEvalProgress(progressScope, candidates.length);
  const results = yield* Effect.forEach(
    candidates,
    (candidate) => executeJudgeCandidate({ candidate, budget, progress }),
    { concurrency: budget.concurrency },
  );

  return {
    results,
    unscored: classification.unscored,
    scored: Array.filterMap(results, (result) =>
      result.status === "scored" ? Option.some(result) : Option.none(),
    ),
    summary: summarizeJudgeResults(classification, results),
  };
});

export const judgeDecisionCandidates = Effect.fn("evals.decisions.judgeCandidates")(function* (
  classification: JudgeFixtureClassification,
) {
  const budget = yield* makeEvalModelCallBudget();

  return yield* executeJudgeCandidates({ classification, budget });
});
