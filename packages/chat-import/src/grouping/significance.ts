import type { SimilarityGraph } from "./types.ts";
import { Array, Number, Option, pipe, Record } from "effect";

const pairCount = (size: number) => (size * (size - 1)) / 2;

const entropyTerm = (observed: number, expected: number) =>
  observed === 0 ? 0 : observed * Math.log(observed / expected);

const bernoulliDivergence = (observed: number, expected: number) =>
  entropyTerm(observed, expected) + entropyTerm(1 - observed, 1 - expected);

export interface PartitionSignificanceOptions {
  readonly graph: SimilarityGraph;
  readonly labels: ReadonlyArray<number>;
}

export const partitionSignificance = ({ graph, labels }: PartitionSignificanceOptions) => {
  const labelOf = new Map(Array.zip(graph.nodes, labels));
  const allPairs = pairCount(graph.nodes.length);
  const totalWeight = Number.sumAll(Array.map(graph.edges, (edge) => edge.weight));

  const internalWeight = pipe(
    graph.edges,
    Array.filter((edge) => labelOf.get(edge.source) === labelOf.get(edge.target)),
    Array.groupBy((edge) => String(labelOf.get(edge.source))),
    Record.map((edges) => Number.sumAll(Array.map(edges, (edge) => edge.weight))),
  );
  const sizes = Record.map(
    Array.groupBy(labels, (label) => String(label)),
    (members) => members.length,
  );

  return pipe(
    Option.liftPredicate(allPairs === 0 ? 0 : totalWeight / allPairs, (density) => density > 0),
    Option.match({
      onNone: () => 0,
      onSome: (density) =>
        Number.sumAll(
          Record.collect(sizes, (label, size) => {
            const pairs = pairCount(size);
            const internal = Option.getOrElse(Record.get(internalWeight, label), () => 0);
            const communityDensity = pairs === 0 ? 0 : Math.min(1, internal / pairs);

            return communityDensity > density
              ? pairs * bernoulliDivergence(communityDensity, density)
              : 0;
          }),
        ),
    }),
  );
};
