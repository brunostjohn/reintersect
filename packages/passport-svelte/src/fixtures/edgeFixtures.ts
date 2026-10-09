import type { PassportEdge, PassportNode } from "@reintersect/effect/types/passport";
import type { FixtureRandom } from "./types";
import { Array, Order } from "effect";
import { RELATIONS } from "./fixtureWords";

interface EdgeOptions {
  readonly nodes: ReadonlyArray<PassportNode>;
  readonly target: number;
  readonly random: FixtureRandom;
  readonly endAt: number;
}

export const MAX_EDGES_PER_NODE = 24;

export const MAX_EDGES = 6000;

const SELF_EDGES = 18;

const EDGE_ORDER = Order.combineAll([
  Order.mapInput(Order.number, (edge: PassportEdge) => edge.firstSeenAt),
  Order.mapInput(Order.number, (edge: PassportEdge) => edge.source),
  Order.mapInput(Order.number, (edge: PassportEdge) => edge.target),
]);

export const makeEdges = ({ nodes, target, random, endAt }: EdgeOptions) => {
  const limit = Math.min(target, MAX_EDGES);
  const degree = new Uint8Array(nodes.length);
  const seen = new Set<number>();
  const edges: PassportEdge[] = [];
  const everyone = nodes.flatMap((node, index) => (node.band === "self" ? [] : [index]));
  const territories = new Map(
    Object.values(Array.groupBy(everyone, (index) => String(nodes[index].territory))).map(
      (members): [number, number[]] => [nodes[members[0]].territory, [...members]],
    ),
  );

  const connect = (source: number, to: number) => {
    const key = Math.min(source, to) * nodes.length + Math.max(source, to);

    if (source === to || seen.has(key) || edges.length >= limit) return;
    if (degree[source] >= MAX_EDGES_PER_NODE || degree[to] >= MAX_EDGES_PER_NODE) return;

    const later = Math.max(nodes[source].firstSeenAt, nodes[to].firstSeenAt);

    seen.add(key);
    degree[source] += 1;
    degree[to] += 1;
    edges.push({
      source,
      target: to,
      relation: random.pick(RELATIONS),
      firstSeenAt: Math.round(later + (endAt - later) * 0.3 * random.next()),
    });

    for (const endpoint of [source, to]) {
      if (nodes[endpoint].band === "self") continue;

      everyone.push(endpoint);
      territories.get(nodes[endpoint].territory)?.push(endpoint);
    }
  };

  const closest = everyone
    .filter((index) => nodes[index].band === "mine")
    .sort((left, right) => nodes[right].salience - nodes[left].salience)
    .slice(0, SELF_EDGES);

  for (const index of closest) connect(0, index);

  for (const _attempt of Array.range(1, limit * 4)) {
    if (edges.length >= limit) break;

    const source = random.pick(everyone);
    const pool = random.chance(0.9) ? territories.get(nodes[source].territory) : everyone;

    connect(source, random.pick(pool ?? everyone));
  }

  return Array.sort(edges, EDGE_ORDER);
};
