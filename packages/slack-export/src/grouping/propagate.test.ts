import type { GraphEdge, SimilarityGraph } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { FastCheck, Option } from "effect";
import { DEFAULT_GROUPING_THRESHOLDS } from "./constants.ts";
import { propagateLabels } from "./propagate.ts";

const clique = (members: ReadonlyArray<number>) =>
  members.flatMap((source, position) =>
    members.slice(position + 1).map((target) => ({ source, target, weight: 1 })),
  );

const EDGES: ReadonlyArray<GraphEdge> = [
  ...clique([0, 1, 2, 3]),
  ...clique([10, 11, 12, 13]),
  { source: 4, target: 0, weight: 1 },
  { source: 4, target: 1, weight: 1 },
  { source: 4, target: 2, weight: 1 },
  { source: 20, target: 3, weight: 1 },
  { source: 20, target: 13, weight: 1 },
];

const GRAPH: SimilarityGraph = {
  nodes: [0, 1, 2, 3, 4, 10, 11, 12, 13, 20, 30],
  edges: EDGES,
};

const SEEDS: ReadonlyMap<number, string> = new Map([
  [0, "kA"],
  [1, "kA"],
  [2, "kA"],
  [10, "kB"],
  [11, "kB"],
  [12, "kB"],
]);

const placementOf = (index: number) => {
  const placements = propagateLabels({
    graph: GRAPH,
    seeds: SEEDS,
    thresholds: DEFAULT_GROUPING_THRESHOLDS,
  });

  return placements.find((placement) => placement.index === index);
};

describe("propagateLabels", () => {
  it("accepts seeds with full confidence", () => {
    expect(placementOf(10)).toEqual({
      index: 10,
      circleKey: Option.some("kB"),
      top1: 1,
      top2: 0,
      outcome: "accept",
    });
  });

  it("accepts a node strongly tied to one seeded cluster", () => {
    const placement = placementOf(4);

    expect(placement?.circleKey).toEqual(Option.some("kA"));
    expect(placement?.outcome).toBe("accept");
    expect(placement?.top1).toBeGreaterThan(0.9);
  });

  it("escalates a node bridging two clusters", () => {
    const placement = placementOf(20);

    expect(placement?.outcome).toBe("escalate");
    expect(placement?.top1).toBeGreaterThan(0);
    expect((placement?.top1 ?? 0) - (placement?.top2 ?? 0)).toBeLessThan(
      DEFAULT_GROUPING_THRESHOLDS.margin,
    );
  });

  it("escalates an isolated node with no circle", () => {
    expect(placementOf(30)).toEqual({
      index: 30,
      circleKey: Option.none(),
      top1: 0,
      top2: 0,
      outcome: "escalate",
    });
  });

  it("escalates every node without seeds", () => {
    const placements = propagateLabels({
      graph: GRAPH,
      seeds: new Map(),
      thresholds: DEFAULT_GROUPING_THRESHOLDS,
    });

    expect(placements.map((placement) => placement.index)).toEqual([...GRAPH.nodes]);
    expect(placements.every((placement) => placement.outcome === "escalate")).toBe(true);
    expect(placements.every((placement) => Option.isNone(placement.circleKey))).toBe(true);
    expect(placements.every((placement) => placement.top1 === 0 && placement.top2 === 0)).toBe(
      true,
    );
  });

  it("is deterministic regardless of node order", () => {
    const options = { seeds: SEEDS, thresholds: DEFAULT_GROUPING_THRESHOLDS };

    const first = propagateLabels({ ...options, graph: GRAPH });
    const second = propagateLabels({ ...options, graph: GRAPH });
    const reversed = propagateLabels({
      ...options,
      graph: { ...GRAPH, nodes: [...GRAPH.nodes].reverse() },
    });

    expect(second).toEqual(first);
    expect(reversed).toEqual(first);
  });

  it.prop(
    "places exactly the graph nodes with ordered scores in the unit interval",
    [
      FastCheck.uniqueArray(FastCheck.nat(40), { maxLength: 25 }),
      FastCheck.array(
        FastCheck.record({
          source: FastCheck.nat(40),
          target: FastCheck.nat(40),
          weight: FastCheck.double({ min: 0, max: 10, noNaN: true }),
        }),
        { maxLength: 80 },
      ),
      FastCheck.array(
        FastCheck.tuple(FastCheck.nat(45), FastCheck.constantFrom("kA", "kB", "kC")),
        {
          maxLength: 15,
        },
      ),
    ],
    ([nodes, edges, seeds]) => {
      const placements = propagateLabels({
        graph: { nodes, edges },
        seeds: new Map(seeds),
        thresholds: DEFAULT_GROUPING_THRESHOLDS,
      });

      expect(placements.map((placement) => placement.index)).toEqual(
        [...nodes].sort((left, right) => left - right),
      );
      expect(
        placements.every(
          (placement) =>
            placement.top2 >= 0 && placement.top2 <= placement.top1 && placement.top1 <= 1,
        ),
      ).toBe(true);
      expect(
        placements.every((placement) =>
          placement.outcome === "accept"
            ? placement.top1 >= DEFAULT_GROUPING_THRESHOLDS.accept &&
              placement.top1 - placement.top2 >= DEFAULT_GROUPING_THRESHOLDS.margin
            : placement.outcome === "escalate",
        ),
      ).toBe(true);
    },
  );
});
