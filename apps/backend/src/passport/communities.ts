/// <reference path="./ngraphLeiden.d.ts" />

import type { PassportGraphNode, PassportPair } from "./types";
import { Array, HashMap, HashSet, Option, Order, pipe, Record } from "effect";
import createGraph from "ngraph.graph";
import { detectClusters } from "ngraph.leiden";
import {
  PASSPORT_COMMUNITY_SIZE_FLOOR,
  PASSPORT_COMMUNITY_SIZE_SHARE,
  PASSPORT_LEIDEN_NODE_LIMIT,
} from "./constants";

interface NeighbourCandidate {
  readonly node: string;
  readonly neighbour: string;
  readonly weight: number;
}

export const bySalienceThenId = Order.combine(
  Order.mapInput(Order.reverse(Order.number), (node: PassportGraphNode) => node.salience),
  Order.mapInput(Order.string, (node: PassportGraphNode) => node.id),
);

export const byPairIds = Order.combine(
  Order.mapInput(Order.string, (pair: PassportPair) => pair.left),
  Order.mapInput(Order.string, (pair: PassportPair) => pair.right),
);

const byWeightThenNeighbour = Order.combine(
  Order.mapInput(Order.reverse(Order.number), (candidate: NeighbourCandidate) => candidate.weight),
  Order.mapInput(Order.string, (candidate: NeighbourCandidate) => candidate.neighbour),
);

interface LeidenOptions {
  readonly ids: ReadonlyArray<string>;
  readonly pairs: ReadonlyArray<PassportPair>;
  readonly seed: number;
}

const leidenLabels = ({ ids, pairs, seed }: LeidenOptions) => {
  const network = createGraph();

  for (const id of ids) network.addNode(id);
  for (const pair of pairs) network.addLink(pair.left, pair.right, { weight: pair.weight });

  const clusters = detectClusters(network, {
    quality: "modularity",
    randomSeed: seed,
    refine: true,
    maxCommunitySize: Math.max(
      PASSPORT_COMMUNITY_SIZE_FLOOR,
      Math.ceil(PASSPORT_COMMUNITY_SIZE_SHARE * ids.length),
    ),
  });

  return HashMap.fromIterable(Array.map(ids, (id) => [id, clusters.getClass(id)] as const));
};

interface CommunitiesOptions {
  readonly nodes: ReadonlyArray<PassportGraphNode>;
  readonly pairs: ReadonlyArray<PassportPair>;
  readonly seed: number;
}

export const communityLabels = ({ nodes, pairs, seed }: CommunitiesOptions) => {
  const ids = pipe(
    nodes,
    Array.sort(bySalienceThenId),
    Array.take(PASSPORT_LEIDEN_NODE_LIMIT),
    Array.map((node) => node.id),
    Array.sort(Order.string),
  );
  const clustered = HashSet.fromIterable(ids);
  const isClustered = (id: string) => HashSet.has(clustered, id);
  const sortedPairs = Array.sort(pairs, byPairIds);

  const labels = Array.match(ids, {
    onEmpty: () => HashMap.empty<string, number>(),
    onNonEmpty: (present) =>
      leidenLabels({
        ids: present,
        pairs: Array.filter(
          sortedPairs,
          (pair) => isClustered(pair.left) && isClustered(pair.right),
        ),
        seed,
      }),
  });
  const attached = pipe(
    sortedPairs,
    Array.flatMap(({ left, right, weight }) => [
      { node: left, neighbour: right, weight },
      { node: right, neighbour: left, weight },
    ]),
    Array.filter(({ node, neighbour }) => !isClustered(node) && isClustered(neighbour)),
    Array.groupBy(({ node }) => node),
    Record.map((candidates) => Array.min(candidates, byWeightThenNeighbour).neighbour),
  );

  return pipe(
    nodes,
    Array.filterMap((node) =>
      pipe(
        Option.liftPredicate(node.id, isClustered),
        Option.orElse(() => Record.get(attached, node.id)),
        Option.flatMap((labelled) => HashMap.get(labels, labelled)),
        Option.map((label) => [node.id, label] as const),
      ),
    ),
    HashMap.fromIterable,
  );
};
