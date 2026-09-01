import type { EvalProgress } from "#evals/progress";
import { Array, Effect, Either, Option } from "effect";
import { decisionGraphJudgeFailureDetails, matchDecisionGraph } from "#evals/decisions/graph/judge";
import {
  type JudgeCandidate,
  type JudgeFixtureClassification,
  summarizeJudgeResults,
} from "#evals/decisions/graph/judgeClassification";
import { scoreDecisionGraph } from "#evals/decisions/graph/score";
import {
  type EvalModelCallBudget,
  makeEvalModelCallBudget,
} from "#evals/decisions/runs/modelCallBudget";
import { withEvalCaseTrace } from "#evals/observability";
import { makeEvalProgress } from "#evals/progress";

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
    .withPermit(matchDecisionGraph({ gold, predicted }).pipe(withEvalCaseTrace(fixture)))
    .pipe(Effect.either);

  yield* progress.step(fixture);

  return Either.match(judged, {
    onLeft: (error) => {
      const failure = decisionGraphJudgeFailureDetails(error);

      return {
        fixture,
        status: "judgeFailed" as const,
        error: failure.message,
        judgeAttempts: failure.attempts,
        judgeUnaccountedUsageCalls: failure.unaccountedUsageCalls,
        judgeUsage: failure.usage,
      };
    },
    onRight: (match) => ({
      fixture,
      status: "scored" as const,
      judgeModel: match.model,
      judgePromptVersion: match.promptVersion,
      judgeReasoningEffort: match.reasoningEffort,
      judgeAttempts: match.attempts,
      judgeUnaccountedUsageCalls: match.unaccountedUsageCalls,
      judgeUsage: match.usage,
      matches: match.matches,
      score: scoreDecisionGraph({ gold, predicted, matches: match.matches }),
    }),
  });
});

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
