import type { ReadableGraph } from "@reintersect/agent-memory";
import type { PassportBand, PassportEdge, PassportNode } from "#schema/passport";
import { Array, HashMap, HashSet, Option, Order, pipe, Record } from "effect";
import { PASSPORT_EDGE_LIMIT, PASSPORT_EDGES_PER_NODE } from "./constants";
import { passportNodeIndex } from "./nodes";

const BAND_RANK = {
  self: 0,
  mine: 1,
  circles: 2,
  unexplored: 3,
} satisfies Record<PassportBand, number>;

type EdgeNode = Pick<PassportNode, "id" | "band" | "salience">;

interface CandidateEdge {
  readonly position: number;
  readonly source: number;
  readonly target: number;
  readonly relation: string;
  readonly count: number;
  readonly firstSeenAt: number;
}

interface Incidence {
  readonly node: number;
  readonly other: number;
  readonly edge: CandidateEdge;
}

const byStoryOrder = Order.combineAll([
  Order.mapInput(Order.number, (edge: CandidateEdge) => edge.firstSeenAt),
  Order.mapInput(Order.number, (edge: CandidateEdge) => edge.source),
  Order.mapInput(Order.number, (edge: CandidateEdge) => edge.target),
]);

const incidenceOrder = (nodes: ReadonlyArray<EdgeNode>) =>
  Order.combineAll([
    Order.mapInput(Order.number, ({ other }: Incidence) => BAND_RANK[nodes[other].band]),
    Order.mapInput(Order.reverse(Order.number), ({ other }: Incidence) => nodes[other].salience),
    Order.mapInput(Order.number, ({ edge }: Incidence) => edge.firstSeenAt),
    Order.mapInput(Order.number, ({ other }: Incidence) => other),
  ]);

const keepOrder = (nodes: ReadonlyArray<EdgeNode>) => {
  const tier = ({ source, target }: CandidateEdge) =>
    Math.min(BAND_RANK.circles, BAND_RANK[nodes[source].band], BAND_RANK[nodes[target].band]);

  return Order.combineAll([
    Order.mapInput(Order.number, tier),
    Order.mapInput(Order.reverse(Order.number), (edge: CandidateEdge) => edge.count),
    byStoryOrder,
  ]);
};

interface PassportEdgesOptions {
  readonly graph: ReadableGraph;
  readonly idOf: HashMap.HashMap<string, string>;
  readonly nodes: ReadonlyArray<EdgeNode>;
}

export const passportEdges = ({ graph, idOf, nodes }: PassportEdgesOptions) => {
  const indexOf = passportNodeIndex(nodes);
  const indexOfKey = (key: string) =>
    pipe(
      HashMap.get(idOf, key),
      Option.flatMap((id) => HashMap.get(indexOf, id)),
    );

  const candidates = Array.filterMap(graph.edges, (edge, position) =>
    pipe(
      Option.all([indexOfKey(edge.source), indexOfKey(edge.target)]),
      Option.filter(([source, target]) => source !== target),
      Option.map(([source, target]) => ({
        position,
        source,
        target,
        relation: edge.relation,
        count: edge.count,
        firstSeenAt: edge.firstSeenAt.getTime(),
      })),
    ),
  );
  const keptByBothEnds = pipe(
    candidates,
    Array.flatMap((edge) => [
      { node: edge.source, other: edge.target, edge },
      { node: edge.target, other: edge.source, edge },
    ]),
    Array.groupBy(({ node }) => String(node)),
    Record.values,
    Array.flatMap((incidences) =>
      pipe(
        Array.sort(incidences, incidenceOrder(nodes)),
        Array.take(PASSPORT_EDGES_PER_NODE),
        Array.map(({ edge }) => edge.position),
      ),
    ),
    Array.groupBy(String),
    Record.filter((ends) => ends.length === 2),
    Record.keys,
    HashSet.fromIterable,
  );

  return pipe(
    candidates,
    Array.filter((edge) => HashSet.has(keptByBothEnds, String(edge.position))),
    Array.sort(keepOrder(nodes)),
    Array.take(PASSPORT_EDGE_LIMIT),
    Array.sort(byStoryOrder),
    Array.map(
      ({ source, target, relation, firstSeenAt }) =>
        ({ source, target, relation, firstSeenAt }) satisfies PassportEdge,
    ),
  );
};
