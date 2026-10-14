import { Array, Option } from "effect";
import { precisionRecall, ratio } from "./ratios.ts";

export interface ClassificationOptions<L extends string> {
  readonly gold: ReadonlyMap<string, L>;
  readonly predicted: ReadonlyMap<string, L>;
  readonly labels?: ReadonlyArray<L>;
}

export const classificationScore = <L extends string>({
  gold,
  predicted,
  labels,
}: ClassificationOptions<L>) => {
  const pairs = Array.map(Array.fromIterable(gold), ([id, label]) => ({
    gold: label,
    predicted: Option.fromNullable(predicted.get(id)),
  }));
  const universe =
    labels ??
    Array.dedupe([...gold.values(), ...Array.getSomes(Array.map(pairs, (pair) => pair.predicted))]);
  const count = (matches: (pair: (typeof pairs)[number]) => boolean) =>
    Array.filter(pairs, matches).length;

  const perLabel = Array.map(universe, (label) => ({
    label,
    support: count((pair) => pair.gold === label),
    ...precisionRecall({
      truePositives: count((pair) => pair.gold === label && Option.contains(pair.predicted, label)),
      predicted: count((pair) => Option.contains(pair.predicted, label)),
      actual: count((pair) => pair.gold === label),
    }),
  }));
  const confusion = Array.map(universe, (goldLabel) =>
    Array.map(universe, (predictedLabel) =>
      count((pair) => pair.gold === goldLabel && Option.contains(pair.predicted, predictedLabel)),
    ),
  );

  return {
    labels: universe,
    perLabel,
    confusion,
    missing: count((pair) => Option.isNone(pair.predicted)),
    accuracy: ratio(
      count((pair) => Option.contains(pair.predicted, pair.gold)),
      pairs.length,
    ),
    macroF1: ratio(
      Array.reduce(perLabel, 0, (sum, { f1 }) => sum + f1),
      perLabel.length,
    ),
  };
};
