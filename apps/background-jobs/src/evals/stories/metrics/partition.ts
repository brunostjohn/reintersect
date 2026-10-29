import { adjustedRandIndex } from "@reintersect/chat-import/grouping";
import { Array, HashMap, HashSet, Number, Option, Order, pipe } from "effect";

export const labelIndexes = (labels: ReadonlyArray<string>) => {
  const indexes = HashMap.fromIterable(
    Array.map(Array.dedupe(labels), (label, index) => [label, index] as const),
  );

  return Array.map(labels, (label) => Option.getOrElse(HashMap.get(indexes, label), () => -1));
};

export const labelAri = (left: ReadonlyArray<string>, right: ReadonlyArray<string>) =>
  adjustedRandIndex(labelIndexes(left), labelIndexes(right));

export const meanPairwiseAri = (runs: ReadonlyArray<ReadonlyArray<string>>) =>
  pipe(
    Array.flatMap(runs, (left, position) =>
      Array.map(Array.drop(runs, position + 1), (right) => labelAri(left, right)),
    ),
    Array.match({
      onEmpty: () => 1,
      onNonEmpty: (values) => Number.sumAll(values) / values.length,
    }),
  );

export const ratio = (numerator: number, denominator: number) =>
  Option.map(
    Option.liftPredicate(denominator, (value) => value > 0),
    (value) => numerator / value,
  );

export const harmonicMean = (left: number, right: number) =>
  left + right === 0 ? 0 : (2 * left * right) / (left + right);

export const jaccard = (left: ReadonlyArray<string>, right: ReadonlyArray<string>) => {
  const leftSet = HashSet.fromIterable(left);
  const rightSet = HashSet.fromIterable(right);
  const union = HashSet.size(HashSet.union(leftSet, rightSet));

  return union === 0 ? 0 : HashSet.size(HashSet.intersection(leftSet, rightSet)) / union;
};

export const mean = (values: ReadonlyArray<number>) =>
  Option.map(
    Option.liftPredicate(values, Array.isNonEmptyReadonlyArray),
    (present) => Number.sumAll(present) / present.length,
  );

export const percentile = (values: ReadonlyArray<number>, share: number) =>
  Option.map(
    Option.liftPredicate(Array.sort(values, Order.number), Array.isNonEmptyReadonlyArray),
    (sorted) =>
      sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(share * sorted.length) - 1))],
  );
