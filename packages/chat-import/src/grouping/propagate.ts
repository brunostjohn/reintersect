import type { GroupingThresholds, Neighbor, SimilarityGraph } from "./types.ts";
import { Array, Option, Order, pipe } from "effect";

const SPREAD_ALPHA = 0.8;

const SPREAD_ITERATIONS = 30;

type ScoreRows = ReadonlyArray<ReadonlyArray<number>>;

interface LabelShare {
  readonly label: number;
  readonly share: number;
}

interface RankedShares {
  readonly top1: number;
  readonly top2: number;
}

const BY_SHARE_THEN_LABEL = Order.combine(
  Order.mapInput(Order.reverse(Order.number), (entry: LabelShare) => entry.share),
  Order.mapInput(Order.number, (entry: LabelShare) => entry.label),
);

const sum = (values: ReadonlyArray<number>) => values.reduce((total, value) => total + value, 0);

const normalizedAdjacency = (graph: SimilarityGraph, nodes: ReadonlyArray<number>) => {
  const positions = new Map(Array.map(nodes, (node, position) => [node, position] as const));

  const links = pipe(
    graph.edges,
    Array.filterMap(({ source, target, weight }) =>
      pipe(
        Option.all([
          Option.fromNullable(positions.get(source)),
          Option.fromNullable(positions.get(target)),
        ]),
        Option.filter(([from, to]) => from !== to && Number.isFinite(weight) && weight > 0),
        Option.map(([from, to]) => ({ from, to, weight })),
      ),
    ),
    Array.flatMap(({ from, to, weight }) => [
      { row: from, index: to, weight },
      { row: to, index: from, weight },
    ]),
  );
  const byRow = Array.groupBy(links, (link) => `${link.row}`);
  const rows = Array.map(
    nodes,
    (_, position): ReadonlyArray<Neighbor> => byRow[`${position}`] ?? [],
  );
  const degrees = Array.map(rows, (row) => sum(Array.map(row, (link) => link.weight)));

  return Array.map(rows, (row, position) =>
    Array.map(row, (link) => ({
      index: link.index,
      weight: link.weight / (Math.sqrt(degrees[position]) * Math.sqrt(degrees[link.index])),
    })),
  );
};

const spreadLabels = (adjacency: ReadonlyArray<ReadonlyArray<Neighbor>>, seedRows: ScoreRows) =>
  Array.reduce(Array.range(1, SPREAD_ITERATIONS), seedRows, (scores) =>
    seedRows.map((seedRow, node) =>
      seedRow.map(
        (seeded, label) =>
          SPREAD_ALPHA *
            adjacency[node].reduce(
              (total, link) => total + link.weight * scores[link.index][label],
              0,
            ) +
          (1 - SPREAD_ALPHA) * seeded,
      ),
    ),
  );

const rankRow = (row: ReadonlyArray<number>, labels: ReadonlyArray<string>) => {
  const total = sum(row);
  const ranked = pipe(
    row,
    Array.map((score, label) => ({ label, share: total > 0 ? score / total : 0 })),
    Array.filter((entry) => entry.share > 0),
    Array.sort(BY_SHARE_THEN_LABEL),
  );
  const shareAt = (rank: number) =>
    pipe(
      Array.get(ranked, rank),
      Option.map((entry) => entry.share),
      Option.getOrElse(() => 0),
    );

  return {
    circleKey: Option.map(Array.head(ranked), (entry) => labels[entry.label]),
    top1: shareAt(0),
    top2: shareAt(1),
  };
};

const outcomeOf = ({ top1, top2 }: RankedShares, thresholds: GroupingThresholds) =>
  top1 > 0 && top1 >= thresholds.accept && top1 - top2 >= thresholds.margin
    ? ("accept" as const)
    : ("escalate" as const);

interface PropagateLabelsOptions {
  readonly graph: SimilarityGraph;
  readonly seeds: ReadonlyMap<number, string>;
  readonly thresholds: GroupingThresholds;
}

export const propagateLabels = ({ graph, seeds, thresholds }: PropagateLabelsOptions) => {
  const nodes = pipe(graph.nodes, Array.sort(Order.number), Array.dedupeAdjacent);
  const labels = pipe(
    Array.fromIterable(seeds.values()),
    Array.sort(Order.string),
    Array.dedupeAdjacent,
  );

  const seedRows = Array.map(nodes, (node) =>
    Array.map(labels, (label) => (seeds.get(node) === label ? 1 : 0)),
  );
  const spread = spreadLabels(normalizedAdjacency(graph, nodes), seedRows);

  return Array.map(nodes, (node, position) =>
    Option.match(Option.fromNullable(seeds.get(node)), {
      onSome: (circleKey) => ({
        index: node,
        circleKey: Option.some(circleKey),
        top1: 1,
        top2: 0,
        outcome: "accept" as const,
      }),
      onNone: () => {
        const ranked = rankRow(spread[position], labels);

        return { index: node, ...ranked, outcome: outcomeOf(ranked, thresholds) };
      },
    }),
  );
};
