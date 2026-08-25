import type { DecisionModelUsage } from "#decisions/modelUsage";
import { Array, Effect, Either, Option } from "effect";
import { DECISION_MODEL_RETRY } from "#decisions/model";
import { evaluateDecisionExtractionFixtures } from "#evals/decisions/extraction/corpus";
import {
  decisionEvalGoldGraphs,
  readDecisionEvalFixtures,
} from "#evals/decisions/extraction/fixtureBundles";
import { matchDecisionGraph } from "#evals/decisions/graph/judge";
import { classifyJudgeFixtures, summarizeJudgeResults } from "#evals/decisions/graph/judgeCorpus";
import { type DecisionGraphScore, scoreDecisionGraph } from "#evals/decisions/graph/score";

type GradedGraph =
  | {
      status: "scored";
      judgeModel: string;
      judgePromptVersion: string;
      judgeReasoningEffort: string;
      judgeUsage: DecisionModelUsage;
      score: DecisionGraphScore;
    }
  | { status: "judgeFailed"; error: string }
  | null;

export const evaluateDecisionExtractionCorpusGraded = Effect.fn(
  "evals.decisions.extraction.graded",
)(function* (directory: string) {
  const fixtures = yield* readDecisionEvalFixtures(directory);
  const goldGraphs = decisionEvalGoldGraphs(fixtures);
  const corpus = yield* evaluateDecisionExtractionFixtures(fixtures);
  const results = yield* Effect.forEach(
    corpus.results,
    (result) =>
      Effect.gen(function* () {
        const gold = goldGraphs[result.fixture];
        if (
          result.status !== "completed" ||
          gold === undefined ||
          result.extraction.outcome !== "decided"
        ) {
          return { ...result, graph: null as GradedGraph };
        }

        const predicted = result.extraction;
        const judged = yield* matchDecisionGraph({ gold, predicted }).pipe(
          Effect.retry(DECISION_MODEL_RETRY),
          Effect.either,
        );

        return Either.match(judged, {
          onLeft: (error) => ({
            ...result,
            graph: { status: "judgeFailed", error: String(error) } as GradedGraph,
          }),
          onRight: (match) => ({
            ...result,
            graph: {
              status: "scored",
              judgeModel: match.model,
              judgePromptVersion: match.promptVersion,
              judgeReasoningEffort: match.reasoningEffort,
              judgeUsage: match.usage,
              score: scoreDecisionGraph({ gold, predicted, matches: match.matches }),
            } as GradedGraph,
          }),
        });
      }),
    { concurrency: 4 },
  );

  const classification = classifyJudgeFixtures({ results: corpus.results, goldGraphs });
  const judgeResults = Array.filterMap(results, (result) => Option.fromNullable(result.graph));

  return {
    summary: {
      ...corpus.summary,
      graph: {
        goldFixtures: Object.keys(goldGraphs).length,
        ...summarizeJudgeResults(classification, judgeResults),
      },
    },
    results,
  };
});
