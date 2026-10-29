import { describe, expect, it } from "@effect/vitest";
import { Array, Either } from "effect";
import { MATCHING_MAX_SMALLER_SIDE, optimalMatching } from "#evals/stories/metrics/matching";

const total = (weights: ReadonlyArray<ReadonlyArray<number>>) =>
  Either.map(optimalMatching(weights), (pairs) =>
    Array.reduce(pairs, 0, (sum, { weight }) => sum + weight),
  );

describe("optimalMatching", () => {
  it("beats the greedy pick when the best single pair blocks a better total", () => {
    const weights = [
      [0.9, 0.8, 0],
      [0.85, 0, 0],
      [0, 0, 0.5],
    ];

    expect(Either.getOrThrow(optimalMatching(weights))).toEqual([
      { row: 0, column: 1, weight: 0.8 },
      { row: 1, column: 0, weight: 0.85 },
      { row: 2, column: 2, weight: 0.5 },
    ]);
    expect(Either.getOrThrow(total(weights))).toBeCloseTo(2.15);
  });

  it("leaves rows unmatched when there are more rows than columns", () => {
    const pairs = Either.getOrThrow(
      optimalMatching([
        [0.2, 0.1],
        [0.7, 0.3],
        [0.6, 0.9],
      ]),
    );

    expect(pairs).toEqual([
      { row: 1, column: 0, weight: 0.7 },
      { row: 2, column: 1, weight: 0.9 },
    ]);
  });

  it("solves the transposed case when there are more columns than rows", () => {
    expect(Either.getOrThrow(optimalMatching([[0.1, 0.4, 0.3]]))).toEqual([
      { row: 0, column: 1, weight: 0.4 },
    ]);
    expect(
      Either.getOrThrow(
        optimalMatching([
          [0.5, 0.6, 0],
          [0.5, 0, 0.2],
        ]),
      ),
    ).toEqual([
      { row: 0, column: 1, weight: 0.6 },
      { row: 1, column: 0, weight: 0.5 },
    ]);
  });

  it("never matches a pair with no weight", () => {
    expect(
      Either.getOrThrow(
        optimalMatching([
          [0, 0],
          [0, 0.4],
        ]),
      ),
    ).toEqual([{ row: 1, column: 1, weight: 0.4 }]);
    expect(Either.getOrThrow(optimalMatching([]))).toEqual([]);
    expect(Either.getOrThrow(optimalMatching([[], []]))).toEqual([]);
  });

  it("refuses a smaller side above the exact limit instead of guessing", () => {
    const size = MATCHING_MAX_SMALLER_SIDE + 1;
    const square = Array.makeBy(size, (row) =>
      Array.makeBy(size, (column) => (row === column ? 1 : 0)),
    );

    expect(Either.isLeft(optimalMatching(square))).toBe(true);
  });

  it("matches the identity on a diagonal at the limit", () => {
    const size = 8;
    const diagonal = Array.makeBy(size, (row) =>
      Array.makeBy(size, (column) => (row === column ? 1 : 0.1)),
    );

    expect(Either.getOrThrow(total(diagonal))).toBeCloseTo(size);
  });
});
