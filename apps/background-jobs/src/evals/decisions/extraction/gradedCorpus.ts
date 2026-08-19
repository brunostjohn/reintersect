import { Array, Effect, Either, Option } from "effect";
import { DECISION_MODEL_RETRY } from "#decisions/model";
import { combineDecisionModelUsage, type DecisionModelUsage } from "#decisions/modelUsage";
import { evaluateDecisionExtractionFixtures } from "#evals/decisions/extraction/corpus";
import {
  decisionEvalGoldGraphs,
  readDecisionEvalFixtures,
} from "#evals/decisions/extraction/fixtureBundles";
import { JUDGE_PROMPT_VERSION, matchDecisionGraph } from "#evals/decisions/graph/judge";
import {
  type DecisionGraphScore,
  scoreDecisionGraph,
  summarizeGraphScores,
} from "#evals/decisions/graph/score";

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

  const scored = Array.filterMap(results, (result) =>
    result.graph?.status === "scored"
      ? Option.some({
          fixture: result.fixture,
          score: result.graph.score,
          judgeModel: result.graph.judgeModel,
          judgeReasoningEffort: result.graph.judgeReasoningEffort,
          judgeUsage: result.graph.judgeUsage,
        })
      : Option.none(),
  );
  return {
    summary: {
      ...corpus.summary,
      graph: {
        goldFixtures: Object.keys(goldGraphs).length,
        judgeFailures: Array.filter(results, (result) => result.graph?.status === "judgeFailed")
          .length,
        judgeModel: Option.getOrNull(Array.head(Array.map(scored, (item) => item.judgeModel))),
        judgePromptVersion: JUDGE_PROMPT_VERSION,
        judgeReasoningEffort: Option.getOrNull(
          Array.head(Array.map(scored, (item) => item.judgeReasoningEffort)),
        ),
        ...summarizeGraphScores(Array.map(scored, (item) => item.score)),
        judgeUsage: combineDecisionModelUsage(Array.map(scored, (item) => item.judgeUsage)),
      },
    },
    results,
  };
});
