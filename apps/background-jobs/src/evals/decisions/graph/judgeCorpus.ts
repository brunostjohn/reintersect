import type { DecidedDecisionExtraction } from "@reintersect/decisions";
import type { GoldDecisionGraph } from "#evals/decisions/graph/gold";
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

type JudgeCandidateResult = Effect.Effect.Success<ReturnType<typeof executeJudgeCandidate>>;

const summarizeJudgeResults = (
  candidates: readonly JudgeCandidate[],
  results: readonly JudgeCandidateResult[],
) => {
  const scored = Array.filterMap(results, (result) =>
    result.status === "scored" ? Option.some(result) : Option.none(),
  );

  return {
    candidates: candidates.length,
    judgeFailures: Array.filter(results, (result) => result.status === "judgeFailed").length,
    judgeModel: Option.getOrNull(Array.head(Array.map(scored, (item) => item.judgeModel))),
    judgePromptVersion: JUDGE_PROMPT_VERSION,
    judgeReasoningEffort: Option.getOrNull(
      Array.head(Array.map(scored, (item) => item.judgeReasoningEffort)),
    ),
    ...summarizeGraphScores(Array.map(scored, (item) => item.score)),
    judgeUsage: combineDecisionModelUsage(Array.map(scored, (item) => item.judgeUsage)),
  };
};

export interface ExecuteJudgeCandidatesOptions {
  readonly candidates: readonly JudgeCandidate[];
  readonly budget: EvalModelCallBudget;
  readonly progressScope?: string;
}

export const executeJudgeCandidates = Effect.fn("evals.decisions.executeJudges")(function* ({
  candidates,
  budget,
  progressScope = "judge",
}: ExecuteJudgeCandidatesOptions) {
  const progress = yield* makeEvalProgress(progressScope, candidates.length);
  const results = yield* Effect.forEach(
    candidates,
    (candidate) => executeJudgeCandidate({ candidate, budget, progress }),
    { concurrency: budget.concurrency },
  );

  return {
    results,
    scored: Array.filterMap(results, (result) =>
      result.status === "scored" ? Option.some(result) : Option.none(),
    ),
    summary: summarizeJudgeResults(candidates, results),
  };
});

export const judgeDecisionCandidates = Effect.fn("evals.decisions.judgeCandidates")(function* (
  candidates: readonly JudgeCandidate[],
) {
  const budget = yield* makeEvalModelCallBudget();

  return yield* executeJudgeCandidates({ candidates, budget });
});

interface StoredResult {
  readonly fixture: string;
  readonly extraction?: { readonly outcome: string } | undefined;
}

export const judgeCandidatesFrom = <A extends StoredResult>(
  results: readonly A[],
  goldGraphs: Record<string, GoldDecisionGraph>,
) =>
  Array.filterMap(results, (result) => {
    const gold = goldGraphs[result.fixture];
    const { extraction } = result;

    return extraction !== undefined && extraction.outcome === "decided" && gold !== undefined
      ? Option.some({
          fixture: result.fixture,
          gold,
          predicted: extraction as unknown as DecidedDecisionExtraction,
        })
      : Option.none();
  });
