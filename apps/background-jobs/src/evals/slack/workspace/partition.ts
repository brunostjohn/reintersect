import { Array, HashMap, Option, pipe } from "effect";

interface LabelledItem {
  readonly gold: string;
  readonly predicted: string;
}

export const countBy = (keys: Iterable<string>) =>
  Array.reduce(Array.fromIterable(keys), HashMap.empty<string, number>(), (counts, key) =>
    HashMap.modifyAt(counts, key, (count) => Option.some(Option.getOrElse(count, () => 0) + 1)),
  );

const pairsOf = (size: number) => (size * (size - 1)) / 2;

const pairCount = (keys: Iterable<string>) =>
  pipe(
    HashMap.values(countBy(keys)),
    Array.fromIterable,
    Array.reduce(0, (sum, size) => sum + pairsOf(size)),
  );

export const ratio = (numerator: number, denominator: number) =>
  denominator === 0 ? 1 : numerator / denominator;

export const harmonicMean = (precision: number, recall: number) =>
  precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);

export const partitionAgreement = (items: ReadonlyArray<LabelledItem>) => {
  const goldPairs = pairCount(Array.map(items, ({ gold }) => gold));
  const predictedPairs = pairCount(Array.map(items, ({ predicted }) => predicted));
  const truePositives = pairCount(
    Array.map(items, ({ gold, predicted }) => `${gold}|${predicted}`),
  );
  const allPairs = pairsOf(items.length);
  const expected = allPairs === 0 ? 0 : (goldPairs * predictedPairs) / allPairs;
  const maximum = (goldPairs + predictedPairs) / 2;
  const precision = ratio(truePositives, predictedPairs);
  const recall = ratio(truePositives, goldPairs);

  return {
    pairwise: {
      goldPairs,
      predictedPairs,
      truePositives,
      precision,
      recall,
      f1: harmonicMean(precision, recall),
    },
    ari: maximum === expected ? 1 : (truePositives - expected) / (maximum - expected),
  };
};
