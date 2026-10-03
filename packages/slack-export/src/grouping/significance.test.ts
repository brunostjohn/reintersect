import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { partitionSignificance } from "./significance.ts";

const clique = (members: ReadonlyArray<number>, weight: number) =>
  Array.flatMap(members, (source, position) =>
    Array.map(Array.drop(members, position + 1), (target) => ({ source, target, weight })),
  );

const TWO_TEAMS = {
  nodes: Array.range(0, 7),
  edges: [
    ...clique([0, 1, 2, 3], 0.9),
    ...clique([4, 5, 6, 7], 0.9),
    { source: 3, target: 4, weight: 0.1 },
  ],
};

describe("partitionSignificance", () => {
  it("scores an empty graph as zero", () => {
    expect(partitionSignificance({ graph: { nodes: [], edges: [] }, labels: [] })).toBe(0);
  });

  it("scores all singletons as zero", () => {
    expect(partitionSignificance({ graph: TWO_TEAMS, labels: Array.range(0, 7) })).toBe(0);
  });

  it("prefers the planted teams over one blob and over split teams", () => {
    const planted = partitionSignificance({ graph: TWO_TEAMS, labels: [0, 0, 0, 0, 1, 1, 1, 1] });
    const blob = partitionSignificance({ graph: TWO_TEAMS, labels: [0, 0, 0, 0, 0, 0, 0, 0] });
    const split = partitionSignificance({ graph: TWO_TEAMS, labels: [0, 0, 1, 1, 2, 2, 3, 3] });

    expect(planted).toBeGreaterThan(blob);
    expect(planted).toBeGreaterThan(split);
  });

  it("gives nothing for a community sparser than the graph", () => {
    const loose = partitionSignificance({ graph: TWO_TEAMS, labels: [0, 1, 2, 3, 3, 5, 6, 7] });

    expect(loose).toBe(0);
  });
});
