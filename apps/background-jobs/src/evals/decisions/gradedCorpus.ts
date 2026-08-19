import { Path } from "@effect/platform";
import { Array, Effect, Either, Option } from "effect";
import { combineDecisionModelUsage, type DecisionModelUsage } from "#decisions/modelUsage";
import { EVAL_MODEL_RETRY, readJsonFixture } from "#evals/corpus";
import { evaluateDecisionExtractionCorpus } from "#evals/decisions/extractionCorpus";
import { GoldDecisionGraphsSchema } from "#evals/decisions/goldGraph";
import {
  type DecisionGraphScore,
  scoreDecisionGraph,
  summarizeGraphScores,
} from "#evals/decisions/graphScore";
import { matchDecisionGraph } from "#evals/decisions/judge";

type GradedGraph =
  | {
      status: "scored";
      judgeModel: string;
      judgeUsage: DecisionModelUsage;
      score: DecisionGraphScore;
    }
  | { status: "judgeFailed"; error: string }
  | null;

export const evaluateDecisionExtractionCorpusGraded = Effect.fn(
  "evals.decisions.extraction.graded",
)(function* (directory: string) {
  const path = yield* Path.Path;

  const goldGraphs = yield* readJsonFixture(
    path.join(directory, "goldGraphs.json"),
    GoldDecisionGraphsSchema,
  );
  const corpus = yield* evaluateDecisionExtractionCorpus(directory);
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
          Effect.retry(EVAL_MODEL_RETRY),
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
        ...summarizeGraphScores(Array.map(scored, (item) => item.score)),
        judgeUsage: combineDecisionModelUsage(Array.map(scored, (item) => item.judgeUsage)),
      },
    },
    results,
  };
});
