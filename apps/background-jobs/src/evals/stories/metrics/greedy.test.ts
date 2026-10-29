import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import {
  bestMatching,
  greedyMatching,
  MATCHING_MAX_SMALLER_SIDE,
} from "#evals/stories/metrics/matching";

describe("greedyMatching", () => {
  it("takes the heaviest pairs first and never reuses a row or a column", () => {
    expect(
      greedyMatching([
        [0.9, 0.8],
        [0.85, 0],
      ]),
    ).toEqual([{ row: 0, column: 0, weight: 0.9 }]);
  });

  it("ignores zero weights", () => {
    expect(greedyMatching([[0, 0]])).toEqual([]);
  });
});

describe("bestMatching", () => {
  it("is exact while the smaller side fits", () => {
    expect(
      bestMatching([
        [0.9, 0.8],
        [0.85, 0],
      ]),
    ).toEqual([
      { row: 0, column: 1, weight: 0.8 },
      { row: 1, column: 0, weight: 0.85 },
    ]);
  });

  it("falls back to greedy above the exact limit", () => {
    const size = MATCHING_MAX_SMALLER_SIDE + 2;
    const diagonal = Array.makeBy(size, (row) =>
      Array.makeBy(size, (column) => (row === column ? 1 : 0)),
    );

    expect(bestMatching(diagonal)).toHaveLength(size);
  });
});
