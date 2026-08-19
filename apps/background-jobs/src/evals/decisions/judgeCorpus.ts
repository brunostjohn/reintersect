import type { DecidedDecisionExtraction } from "@reintersect/decisions";
import type { GoldDecisionGraph } from "#evals/decisions/goldGraph";
import { Array, Effect, Either, Option } from "effect";
import { combineDecisionModelUsage } from "#decisions/modelUsage";
import { EVAL_MODEL_RETRY, evalCorpusConcurrency } from "#evals/corpus";
import { scoreDecisionGraph, summarizeGraphScores } from "#evals/decisions/graphScore";
import { matchDecisionGraph } from "#evals/decisions/judge";
import { makeEvalProgress } from "#evals/progress";

export interface JudgeCandidate {
  fixture: string;
  gold: GoldDecisionGraph;
  predicted: DecidedDecisionExtraction;
}

export const judgeDecisionCandidates = Effect.fn("evals.decisions.judgeCandidates")(function* (
  candidates: readonly JudgeCandidate[],
) {
  const concurrency = yield* evalCorpusConcurrency;
  const progress = yield* makeEvalProgress("judge", candidates.length);
  const results = yield* Effect.forEach(
    candidates,
    ({ fixture, gold, predicted }) =>
      matchDecisionGraph({ gold, predicted }).pipe(
        Effect.tap(() => progress.step(fixture)),
        Effect.retry(EVAL_MODEL_RETRY),
        Effect.either,
        Effect.map(
          Either.match({
            onLeft: (error) => ({ fixture, status: "judgeFailed" as const, error: String(error) }),
            onRight: (judged) => ({
              fixture,
              status: "scored" as const,
              judgeModel: judged.model,
              judgeUsage: judged.usage,
              matches: judged.matches,
              score: scoreDecisionGraph({ gold, predicted, matches: judged.matches }),
            }),
          }),
        ),
      ),
    { concurrency },
  );
  const scored = Array.filterMap(results, (result) =>
    result.status === "scored" ? Option.some(result) : Option.none(),
  );

  return {
    results,
    scored,
    summary: {
      candidates: candidates.length,
      judgeFailures: Array.filter(results, (result) => result.status === "judgeFailed").length,
      judgeModel: Option.getOrNull(Array.head(Array.map(scored, (item) => item.judgeModel))),
      ...summarizeGraphScores(Array.map(scored, (item) => item.score)),
      judgeUsage: combineDecisionModelUsage(Array.map(scored, (item) => item.judgeUsage)),
    },
  };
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
