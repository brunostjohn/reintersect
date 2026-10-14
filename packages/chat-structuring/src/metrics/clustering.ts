import { Array, HashSet, Order, pipe, Record } from "effect";
import { SMALLTALK } from "#contract/index";
import { maximumWeightMatching } from "./assignment.ts";
import { harmonicMean, precisionRecall, ratio } from "./ratios.ts";

export type Clustering = ReadonlyMap<string, string>;

export interface ClusteringPair {
  readonly gold: Clustering;
  readonly predicted: Clustering;
}

export interface ExactMatchOptions extends ClusteringPair {
  readonly singletons: "include" | "exclude";
}

const UNFILED = "unfiled";

export const smalltalkAsSingletons = (labels: Clustering) =>
  new Map(
    Array.map(Array.fromIterable(labels), ([id, label]) =>
      label === SMALLTALK ? ([id, `${SMALLTALK}:${id}`] as const) : ([id, label] as const),
    ),
  );

const aligned = ({ gold, predicted }: ClusteringPair) =>
  Array.map(Array.fromIterable(gold), ([id, goldCluster]) => ({
    id,
    gold: goldCluster,
    predicted: predicted.get(id) ?? `${UNFILED}:${id}`,
  }));

const sizes = (labels: ReadonlyArray<string>) =>
  Record.map(
    Array.groupBy(labels, (label) => label),
    (members) => members.length,
  );

const contingency = (pair: ClusteringPair) => {
  const rows = aligned(pair);

  return {
    total: rows.length,
    goldSizes: sizes(Array.map(rows, ({ gold }) => gold)),
    predictedSizes: sizes(Array.map(rows, ({ predicted }) => predicted)),
    cells: pipe(
      Array.groupBy(rows, ({ gold }) => gold),
      Record.toEntries,
      Array.flatMap(([gold, members]) =>
        pipe(
          Array.groupBy(members, ({ predicted }) => predicted),
          Record.toEntries,
          Array.map(([predicted, shared]) => ({ gold, predicted, count: shared.length })),
        ),
      ),
    ),
  };
};

const entropy = (counts: ReadonlyArray<number>, total: number) =>
  Array.reduce(counts, 0, (sum, count) => sum - (count / total) * Math.log(count / total));

export const variationOfInformationScore = (pair: ClusteringPair) => {
  const { total, goldSizes, predictedSizes, cells } = contingency(pair);

  if (total === 0) return 0;
  if (total === 1) return 100;

  const joint = entropy(
    Array.map(cells, ({ count }) => count),
    total,
  );
  const variation =
    2 * joint -
    entropy(Record.values(goldSizes), total) -
    entropy(Record.values(predictedSizes), total);

  return 100 * (1 - variation / Math.log(total));
};

export const oneToOneScore = (pair: ClusteringPair) => {
  const { total, goldSizes, predictedSizes, cells } = contingency(pair);
  const predictedIds = Record.keys(predictedSizes);
  const overlap = new Map(
    Array.map(cells, (cell) => [`${cell.gold}\u0000${cell.predicted}`, cell.count] as const),
  );
  const weights = Array.map(Record.keys(goldSizes), (gold) =>
    Array.map(predictedIds, (predicted) => overlap.get(`${gold}\u0000${predicted}`) ?? 0),
  );

  return 100 * ratio(maximumWeightMatching(weights), total);
};

export const shenFScore = (pair: ClusteringPair) => {
  const { total, goldSizes, predictedSizes, cells } = contingency(pair);
  const best = pipe(
    Array.groupBy(cells, ({ gold }) => gold),
    Record.map((goldCells) =>
      Array.reduce(goldCells, 0, (top, { gold, predicted, count }) =>
        Math.max(
          top,
          harmonicMean(
            ratio(count, predictedSizes[predicted] ?? 0),
            ratio(count, goldSizes[gold] ?? 0),
          ),
        ),
      ),
    ),
  );
  const weighted = Array.reduce(
    Record.toEntries(goldSizes),
    0,
    (sum, [gold, size]) => sum + size * (best[gold] ?? 0),
  );

  return 100 * ratio(weighted, total);
};

const signatures = (
  rows: ReadonlyArray<readonly [string, string]>,
  singletons: "include" | "exclude",
) =>
  pipe(
    Array.groupBy(rows, ([, cluster]) => cluster),
    Record.values,
    Array.filter((members) => singletons === "include" || members.length > 1),
    Array.map((members) =>
      Array.sort(
        Array.map(members, ([id]) => id),
        Order.string,
      ).join("\u0000"),
    ),
    HashSet.fromIterable,
  );

export const exactMatchScore = ({ singletons, ...pair }: ExactMatchOptions) => {
  const rows = aligned(pair);
  const gold = signatures(
    Array.map(rows, ({ id, gold: cluster }) => [id, cluster] as const),
    singletons,
  );
  const predicted = signatures(
    Array.map(rows, ({ id, predicted: cluster }) => [id, cluster] as const),
    singletons,
  );
  const matched = HashSet.size(HashSet.intersection(gold, predicted));
  const score = precisionRecall({
    truePositives: matched,
    predicted: HashSet.size(predicted),
    actual: HashSet.size(gold),
  });

  return {
    matched,
    gold: HashSet.size(gold),
    predicted: HashSet.size(predicted),
    precision: 100 * score.precision,
    recall: 100 * score.recall,
    f1: 100 * score.f1,
  };
};

export const scoreClustering = (pair: ClusteringPair) => ({
  messages: pair.gold.size,
  exactMatch: exactMatchScore({ ...pair, singletons: "exclude" }),
  exactMatchWithSingletons: exactMatchScore({ ...pair, singletons: "include" }),
  oneToOne: oneToOneScore(pair),
  variationOfInformation: variationOfInformationScore(pair),
  shenF: shenFScore(pair),
});
