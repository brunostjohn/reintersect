import type { ReadableGraph, ReadableGraphEdge } from "@reintersect/agent-memory";
import type { PassportBand, PassportEdge } from "#schema/passport";
import { describe, expect, it } from "@effect/vitest";
import { Array, HashMap, HashSet, Option, Order } from "effect";
import { PASSPORT_EDGE_LIMIT, PASSPORT_EDGES_PER_NODE } from "./constants";
import { passportEdges } from "./edges";

interface EdgeNodeFixture {
  readonly id: string;
  readonly band: PassportBand;
  readonly salience: number;
}

const edgeNode = (id: string, band: PassportBand, salience = 0.5) => ({ id, band, salience });

const idOfNodes = (nodes: ReadonlyArray<EdgeNodeFixture>) =>
  HashMap.fromIterable(Array.map(nodes, (node) => [`name:${node.id}`, node.id] as const));

interface LinkOptions {
  readonly source: string;
  readonly target: string;
  readonly day?: number;
  readonly count?: number;
}

const link = ({ source, target, day = 0, count = 1 }: LinkOptions) =>
  ({
    source: `name:${source}`,
    target: `name:${target}`,
    relation: "works_with",
    count,
    firstSeenAt: new Date(Date.UTC(2026, 0, 1 + day)),
  }) satisfies ReadableGraphEdge;

const graphOf = (edges: ReadonlyArray<ReadableGraphEdge>) =>
  ({ nodes: [], edges, coMentions: [] }) satisfies ReadableGraph;

const neighboursOf = (edges: ReadonlyArray<PassportEdge>, index: number) =>
  Array.filterMap(edges, (edge) => {
    if (edge.source === index) return Option.some(edge.target);
    if (edge.target === index) return Option.some(edge.source);
    return Option.none();
  });

const byStoryOrder = Order.combineAll([
  Order.mapInput(Order.number, (edge: PassportEdge) => edge.firstSeenAt),
  Order.mapInput(Order.number, (edge: PassportEdge) => edge.source),
  Order.mapInput(Order.number, (edge: PassportEdge) => edge.target),
]);

describe("passport edges", () => {
  it("maps graph keys to node indices and drops unknown ends", () => {
    const nodes = [edgeNode("self", "self"), edgeNode("a", "mine"), edgeNode("b", "circles")];
    const edges = passportEdges({
      graph: graphOf([
        link({ source: "b", target: "a", day: 3 }),
        link({ source: "self", target: "b", day: 1 }),
        link({ source: "a", target: "ghost", day: 0 }),
      ]),
      idOf: idOfNodes(nodes),
      nodes,
    });

    expect(edges).toStrictEqual([
      { source: 0, target: 2, relation: "works_with", firstSeenAt: Date.UTC(2026, 0, 2) },
      { source: 2, target: 1, relation: "works_with", firstSeenAt: Date.UTC(2026, 0, 4) },
    ]);
  });

  it("keeps each node's best 24 edges by band, salience and first seen", () => {
    const leaves = [
      edgeNode("self", "self", 1),
      ...Array.makeBy(3, (index) => edgeNode(`mine-${index}`, "mine", 0.1)),
      ...Array.makeBy(10, (index) => edgeNode(`circle-${index}`, "circles", 0.2)),
      ...Array.makeBy(16, (index) =>
        edgeNode(`far-${String(index).padStart(2, "0")}`, "unexplored", index < 8 ? 0.9 : 0.4),
      ),
    ];
    const nodes = [edgeNode("hub", "unexplored", 1), ...leaves];
    const edges = passportEdges({
      graph: graphOf(
        Array.map(leaves, (leaf, index) =>
          link({
            source: "hub",
            target: leaf.id,
            day: leaf.id.startsWith("far-") ? 40 - index : index,
          }),
        ),
      ),
      idOf: idOfNodes(nodes),
      nodes,
    });
    const kept = HashSet.fromIterable(
      Array.map(neighboursOf(edges, 0), (index) => nodes[index].id),
    );
    const dropped = Array.makeBy(6, (index) => `far-${String(index + 8).padStart(2, "0")}`);

    expect(edges).toHaveLength(PASSPORT_EDGES_PER_NODE);
    expect(Array.every(Array.take(leaves, 22), (leaf) => HashSet.has(kept, leaf.id))).toBe(true);
    expect(HashSet.has(kept, "far-14")).toBe(true);
    expect(HashSet.has(kept, "far-15")).toBe(true);
    expect(Array.some(dropped, (id) => HashSet.has(kept, id))).toBe(false);
  });

  it("drops an edge that either end ranks outside its cap", () => {
    const hub = edgeNode("hub", "unexplored", 0.5);
    const rivals = Array.makeBy(PASSPORT_EDGES_PER_NODE, (index) =>
      edgeNode(`rival-${index}`, "unexplored", 0.5),
    );
    const leaf = edgeNode("leaf", "mine", 0.5);
    const nodes = [
      hub,
      leaf,
      ...Array.makeBy(PASSPORT_EDGES_PER_NODE, (index) => edgeNode(`top-${index}`, "mine", 0.9)),
      ...rivals,
    ];
    const edges = passportEdges({
      graph: graphOf([
        link({ source: "leaf", target: "hub" }),
        ...Array.makeBy(PASSPORT_EDGES_PER_NODE, (index) =>
          link({ source: "leaf", target: `top-${index}` }),
        ),
        ...Array.map(rivals, (rival) => link({ source: "hub", target: rival.id })),
      ]),
      idOf: idOfNodes(nodes),
      nodes,
    });

    expect(neighboursOf(edges, 1)).not.toContain(0);
    expect(neighboursOf(edges, 1)).toHaveLength(PASSPORT_EDGES_PER_NODE);
  });

  it("caps the total while keeping every self and mine edge", () => {
    const nodes = Array.makeBy(600, (index) => {
      if (index === 0) return edgeNode("n000", "self", 1);
      if (index <= 40) return edgeNode(`n${String(index).padStart(3, "0")}`, "mine", 0.3);
      return edgeNode(
        `n${String(index).padStart(3, "0")}`,
        index % 2 === 0 ? "circles" : "unexplored",
        0.6,
      );
    });
    const graphEdges = Array.flatMap(nodes, (node, index) =>
      Array.makeBy(12, (step) =>
        link({
          source: node.id,
          target: nodes[(index + step + 1) % nodes.length].id,
          day: (index + step) % 30,
          count: 1 + ((index * 7 + step) % 5),
        }),
      ),
    );
    const edges = passportEdges({ graph: graphOf(graphEdges), idOf: idOfNodes(nodes), nodes });
    const indexOfKey = (key: string) => Number(key.slice(6));
    const touchesMine = (edge: PassportEdge) =>
      Array.some(
        [edge.source, edge.target],
        (index) => nodes[index].band === "self" || nodes[index].band === "mine",
      );
    const keptMine = Array.filter(edges, touchesMine);
    const expectedMine = Array.filter(graphEdges, (edge) =>
      Array.some([edge.source, edge.target], (key) => indexOfKey(key) <= 40),
    );

    const keptPairs = HashSet.fromIterable(
      Array.map(edges, (edge) => `${edge.source}:${edge.target}`),
    );
    const [dropped, kept] = Array.partition(
      Array.filter(
        graphEdges,
        (edge) => indexOfKey(edge.source) > 40 && indexOfKey(edge.target) > 40,
      ),
      (edge) => HashSet.has(keptPairs, `${indexOfKey(edge.source)}:${indexOfKey(edge.target)}`),
    );

    expect(graphEdges).toHaveLength(7200);
    expect(edges).toHaveLength(PASSPORT_EDGE_LIMIT);
    expect(keptMine).toHaveLength(expectedMine.length);
    expect(dropped).toHaveLength(7200 - PASSPORT_EDGE_LIMIT);
    expect(Math.min(...Array.map(kept, (edge) => edge.count))).toBeGreaterThanOrEqual(
      Math.max(...Array.map(dropped, (edge) => edge.count)),
    );
  });

  it("orders edges by first seen, then source and target", () => {
    const nodes = Array.makeBy(30, (index) =>
      edgeNode(`n${String(index).padStart(2, "0")}`, "circles", index / 30),
    );
    const edges = passportEdges({
      graph: graphOf(
        Array.makeBy(29, (index) =>
          link({ source: nodes[index + 1].id, target: nodes[(index * 7) % 29].id, day: index % 4 }),
        ),
      ),
      idOf: idOfNodes(nodes),
      nodes,
    });

    expect(edges.length).toBeGreaterThan(20);
    expect(edges).toStrictEqual(Array.sort(edges, byStoryOrder));
  });
});
