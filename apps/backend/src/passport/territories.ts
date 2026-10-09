import type { ReadableGraph } from "@reintersect/agent-memory";
import type { PassportTerritory } from "#schema/passport";
import type { PassportGraphNode, PassportPair, PassportTerritoryGroup } from "./types";
import { Array, HashMap, HashSet, Number, Option, Order, pipe, Record } from "effect";
import { byPairIds, bySalienceThenId, communityLabels } from "./communities";
import {
  PASSPORT_AFFINITY_WEIGHTS,
  PASSPORT_CLUSTER_LIMIT,
  PASSPORT_CLUSTER_MIN_SIZE,
  PASSPORT_CO_MENTION_PAIR_WEIGHT,
  PASSPORT_FLOAT_DECIMALS,
  PASSPORT_RELATION_PAIR_WEIGHT,
  PASSPORT_TERRITORY_CHAPTER_LIMIT,
  PASSPORT_TERRITORY_CHAPTER_MIN_AFFINITY,
} from "./constants";

interface WeightedPairsOptions {
  readonly graph: ReadableGraph;
  readonly idOf: HashMap.HashMap<string, string>;
}

export const weightedPairs = ({ graph, idOf }: WeightedPairsOptions) =>
  pipe(
    [
      ...Array.map(graph.edges, (edge) => ({
        left: edge.source,
        right: edge.target,
        weight: PASSPORT_RELATION_PAIR_WEIGHT * edge.count,
      })),
      ...Array.map(graph.coMentions, (mention) => ({
        left: mention.left,
        right: mention.right,
        weight: PASSPORT_CO_MENTION_PAIR_WEIGHT * mention.count,
      })),
    ],
    Array.filterMap(({ left, right, weight }) =>
      pipe(
        Option.all([HashMap.get(idOf, left), HashMap.get(idOf, right)]),
        Option.filter(([leftId, rightId]) => leftId !== rightId),
        Option.map(([leftId, rightId]) => ({
          left: Order.min(Order.string)(leftId, rightId),
          right: Order.max(Order.string)(leftId, rightId),
          weight,
        })),
      ),
    ),
    Array.groupBy(({ left, right }) => `${left}\u001f${right}`),
    Record.values,
    Array.map((group) => ({
      left: group[0].left,
      right: group[0].right,
      weight: Number.sumAll(Array.map(group, (pair) => pair.weight)),
    })),
    Array.sort(byPairIds),
  );

const affinityWeight = (node: PassportGraphNode) =>
  node.band === "self" ? 0 : PASSPORT_AFFINITY_WEIGHTS[node.band];

const byClusterSizeThenFirstId = Order.combine(
  Order.mapInput(
    Order.reverse(Order.number),
    (members: Array.NonEmptyReadonlyArray<PassportGraphNode>) => members.length,
  ),
  Order.mapInput(Order.string, (members: Array.NonEmptyReadonlyArray<PassportGraphNode>) =>
    Array.min(
      Array.map(members, (node) => node.id),
      Order.string,
    ),
  ),
);

const byTerritoryStanding = Order.combineAll([
  Order.mapInput(Order.reverse(Order.number), (group: PassportTerritoryGroup) => group.affinity),
  Order.mapInput(Order.reverse(Order.number), (group: PassportTerritoryGroup) => group.size),
  Order.mapInput(Order.string, (group: PassportTerritoryGroup) => group.name),
]);

interface DetectTerritoriesOptions {
  readonly nodes: ReadonlyArray<PassportGraphNode>;
  readonly pairs: ReadonlyArray<PassportPair>;
  readonly seed: number;
}

export const detectTerritories = ({ nodes, pairs, seed }: DetectTerritoriesOptions) => {
  const others = Array.filter(nodes, (node) => node.band !== "self");
  const labels = communityLabels({ nodes: others, pairs, seed });

  const clusters = pipe(
    others,
    Array.filterMap((node) =>
      Option.map(HashMap.get(labels, node.id), (label) => ({ node, label })),
    ),
    Array.groupBy(({ label }) => String(label)),
    Record.values,
    Array.map((entries) => Array.map(entries, ({ node }) => node)),
    Array.filter((members) => members.length >= PASSPORT_CLUSTER_MIN_SIZE),
    Array.sort(byClusterSizeThenFirstId),
    Array.take(PASSPORT_CLUSTER_LIMIT),
  );
  const clusteredIds = HashSet.fromIterable(
    Array.flatMap(clusters, (members) => Array.map(members, (node) => node.id)),
  );
  const scattered = Array.filter(others, (node) => !HashSet.has(clusteredIds, node.id));
  const drafts = [
    ...Array.map(clusters, (members) => ({ kind: "cluster" as const, members })),
    ...Array.match(scattered, {
      onEmpty: () => [],
      onNonEmpty: (members) => [{ kind: "scattered" as const, members }],
    }),
  ];

  const draftOf = HashMap.fromIterable(
    Array.flatMap(drafts, ({ members }, draft) =>
      Array.map(members, (node) => [node.id, draft] as const),
    ),
  );
  const intraWeight = pipe(
    pairs,
    Array.filter(({ left, right }) =>
      pipe(
        Option.all([HashMap.get(draftOf, left), HashMap.get(draftOf, right)]),
        Option.exists(([leftDraft, rightDraft]) => leftDraft === rightDraft),
      ),
    ),
    Array.flatMap(({ left, right, weight }) => [
      { id: left, weight },
      { id: right, weight },
    ]),
    Array.groupBy(({ id }) => id),
    Record.map((entries) => Number.sumAll(Array.map(entries, ({ weight }) => weight))),
  );
  const byCentrality = Order.combine(
    Order.mapInput(Order.reverse(Order.number), (node: PassportGraphNode) =>
      Option.getOrElse(Record.get(intraWeight, node.id), () => 0),
    ),
    bySalienceThenId,
  );
  const affinityTotal = Number.sumAll(Array.map(others, affinityWeight));

  const ranked = Array.map(drafts, ({ kind, members }) => ({
    kind,
    name: Array.min(members, kind === "cluster" ? byCentrality : bySalienceThenId).name,
    size: members.length,
    affinity:
      affinityTotal === 0
        ? 0
        : Number.round(
            Number.sumAll(Array.map(members, affinityWeight)) / affinityTotal,
            PASSPORT_FLOAT_DECIMALS,
          ),
    nodeIds: Array.sort(
      Array.map(members, (node) => node.id),
      Order.string,
    ),
  }));
  const groups = [
    ...Array.sort(
      Array.filter(ranked, (group) => group.kind === "cluster"),
      byTerritoryStanding,
    ),
    ...Array.filter(ranked, (group) => group.kind === "scattered"),
  ];

  const territoryOf = HashMap.fromIterable([
    ...Array.flatMap(groups, (group, territory) =>
      Array.map(group.nodeIds, (id) => [id, territory] as const),
    ),
    ...Array.map(
      Array.filter(nodes, (node) => node.band === "self"),
      (node) => [node.id, 0] as const,
    ),
  ]);

  return { groups, territoryOf };
};

export const territoryChapter = (territories: ReadonlyArray<PassportTerritory>) =>
  Option.liftPredicate(
    pipe(
      territories,
      Array.filter((territory) => territory.kind === "cluster" && territory.affinity > 0),
      Array.take(PASSPORT_TERRITORY_CHAPTER_LIMIT),
      Array.filter(
        (territory, index) =>
          index === 0 || territory.affinity >= PASSPORT_TERRITORY_CHAPTER_MIN_AFFINITY,
      ),
      Array.map((territory) => territory.id),
    ),
    Array.isNonEmptyReadonlyArray<number>,
  );
