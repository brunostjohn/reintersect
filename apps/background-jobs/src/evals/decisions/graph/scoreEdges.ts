import type { DecidedDecisionExtraction } from "@reintersect/decisions";
import type { GoldDecisionGraph } from "#evals/decisions/graph/gold";
import type { PreparedGraphScore } from "#evals/decisions/graph/scorePreparation";
import { Array, HashMap, HashSet, Option, pipe } from "effect";
import { typeScore } from "#evals/decisions/graph/scoreMath";

interface EdgeTotals {
  gold: number;
  predicted: number;
  matchedPredicted: number;
  coveredGold: number;
}

interface ScoreDecisionEdgesOptions {
  gold: GoldDecisionGraph;
  predicted: DecidedDecisionExtraction;
  goalKeysByPredictedId: PreparedGraphScore["goalKeysByPredictedId"];
  evidenceKeysByPredictedId: PreparedGraphScore["evidenceKeysByPredictedId"];
  optionKeysByPredictedId: PreparedGraphScore["optionKeysByPredictedId"];
}

const edgeScore = (
  goldEdges: readonly string[],
  mappedPredictedEdges: readonly HashSet.HashSet<string>[],
) => {
  const goldSet = HashSet.fromIterable(goldEdges);
  const coveredGold = pipe(
    mappedPredictedEdges,
    Array.flatMap((keys) => Array.fromIterable(HashSet.intersection(keys, goldSet))),
    HashSet.fromIterable,
    HashSet.size,
  );
  const matchedPredicted = Array.filter(
    mappedPredictedEdges,
    (keys) => HashSet.size(HashSet.intersection(keys, goldSet)) > 0,
  ).length;

  return {
    gold: HashSet.size(goldSet),
    predicted: mappedPredictedEdges.length,
    matchedPredicted,
    coveredGold,
  };
};

const sumEdgeScores = (scores: readonly EdgeTotals[]) => {
  const totals = Array.reduce(
    scores,
    { gold: 0, predicted: 0, matchedPredicted: 0, coveredGold: 0 },
    (acc, score) => ({
      gold: acc.gold + score.gold,
      predicted: acc.predicted + score.predicted,
      matchedPredicted: acc.matchedPredicted + score.matchedPredicted,
      coveredGold: acc.coveredGold + score.coveredGold,
    }),
  );

  return typeScore(totals.matchedPredicted, totals.coveredGold, totals.predicted, totals.gold);
};

export const scoreDecisionEdges = ({
  gold,
  predicted,
  goalKeysByPredictedId,
  evidenceKeysByPredictedId,
  optionKeysByPredictedId,
}: ScoreDecisionEdgesOptions) => {
  const mapEdges = (
    ids: readonly string[],
    index: HashMap.HashMap<string, HashSet.HashSet<string>>,
  ) =>
    Array.map(ids, (id) =>
      pipe(
        HashMap.get(index, id),
        Option.getOrElse(() => HashSet.empty<string>()),
      ),
    );
  const decisionEvidence = sumEdgeScores([
    edgeScore(
      gold.decision.evidenceKeys,
      mapEdges(predicted.decision.evidenceIds, evidenceKeysByPredictedId),
    ),
  ]);
  const decisionGoals = sumEdgeScores([
    edgeScore(gold.decision.goalKeys, mapEdges(predicted.decision.goalIds, goalKeysByPredictedId)),
  ]);
  const optionEdgeScore = (chosen: boolean | null) => {
    const goldOptions = Array.filter(
      gold.options,
      (option) => chosen === null || (option.disposition === "chosen") === chosen,
    );
    const goldEdges = Array.flatMap(goldOptions, (option) =>
      Array.map(option.reasonEvidenceKeys, (evidenceKey) => `${option.key}\u0000${evidenceKey}`),
    );
    const predictedOptions = Array.filter(
      predicted.options,
      (option) => chosen === null || (option.disposition === "chosen") === chosen,
    );
    const predictedEdges = Array.flatMap(predictedOptions, (option) =>
      option.disposition === "chosen"
        ? []
        : Array.map(option.reasonEvidenceIds, (evidenceId) =>
            pipe(
              HashMap.get(optionKeysByPredictedId, option.id),
              Option.getOrElse(() => HashSet.empty<string>()),
              Array.fromIterable,
              Array.flatMap((optionKey) =>
                pipe(
                  HashMap.get(evidenceKeysByPredictedId, evidenceId),
                  Option.getOrElse(() => HashSet.empty<string>()),
                  Array.fromIterable,
                  Array.map((evidenceKey) => `${optionKey}\u0000${evidenceKey}`),
                ),
              ),
              HashSet.fromIterable,
            ),
          ),
    );

    return sumEdgeScores([edgeScore(goldEdges, predictedEdges)]);
  };

  return {
    decisionEvidence,
    decisionGoals,
    optionReasonEvidence: optionEdgeScore(null),
    alternativeReasonEvidence: optionEdgeScore(false),
    chosenReasonEvidence: optionEdgeScore(true),
  };
};
