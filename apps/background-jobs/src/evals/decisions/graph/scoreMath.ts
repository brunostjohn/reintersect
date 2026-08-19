import type { GraphNodeMatch } from "#evals/decisions/graph/gold";
import { Array, HashSet } from "effect";

export interface GraphTypeScore {
  gold: number;
  predicted: number;
  matched: number;
  coveredGold: number;
  precision: number;
  recall: number;
  f1: number;
}

export interface AccuracyScore {
  correct: number;
  total: number;
  accuracy: number;
}

export interface SetScore {
  precision: number;
  recall: number;
  f1: number;
}

const ratio = (numerator: number, denominator: number) =>
  denominator === 0 ? 1 : numerator / denominator;

export const typeScore = (
  matchedPredicted: number,
  coveredGold: number,
  predicted: number,
  gold: number,
): GraphTypeScore => {
  const precision = ratio(matchedPredicted, predicted);
  const recall = ratio(coveredGold, gold);

  return {
    gold,
    predicted,
    matched: matchedPredicted,
    coveredGold,
    precision,
    recall,
    f1: precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall),
  };
};

export const accuracy = (correct: number, total: number): AccuracyScore => ({
  correct,
  total,
  accuracy: ratio(correct, total),
});

export const setScore = (gold: readonly string[], predicted: readonly string[]): SetScore => {
  const goldSet = HashSet.fromIterable(gold);
  const predictedIds = Array.dedupe(predicted);
  const overlap = Array.filter(predictedIds, (id) => HashSet.has(goldSet, id)).length;
  const precision = ratio(overlap, predictedIds.length);
  const recall = ratio(overlap, HashSet.size(goldSet));

  return {
    precision,
    recall,
    f1: precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall),
  };
};

export const coveredGoldCount = (matches: readonly GraphNodeMatch[]) =>
  HashSet.size(HashSet.fromIterable(Array.map(matches, (match) => match.goldKey)));

export const matchedPredictedCount = (matches: readonly GraphNodeMatch[]) =>
  HashSet.size(HashSet.fromIterable(Array.map(matches, (match) => match.predictedId)));
