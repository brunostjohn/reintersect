import type { StoryNeighbor, StoryUnitVector } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array, HashMap, Option, Order, pipe } from "effect";
import { nearestNeighbors } from "./knn.ts";

const byOwner = Order.mapInput(
  Order.string,
  ([owner]: readonly [string, ReadonlyArray<StoryNeighbor>]) => owner,
);

const ranked = (rankings: HashMap.HashMap<string, ReadonlyArray<StoryNeighbor>>) =>
  pipe(
    Array.fromIterable(rankings),
    Array.sort(byOwner),
    Array.map(([owner, neighbors]) => [owner, Array.map(neighbors, ({ unitKey }) => unitKey)]),
  );

const VECTORS: ReadonlyArray<StoryUnitVector> = [
  { unitKey: "d", vector: [0.8, 0.6, 0] },
  { unitKey: "a", vector: [1, 0, 0] },
  { unitKey: "e", vector: [0, 1, 0] },
  { unitKey: "c", vector: [2, 0, 0] },
  { unitKey: "b", vector: [1, 0, 0] },
];

describe("nearestNeighbors", () => {
  it("keeps the k most similar units above the floor, breaking ties by unit key", () => {
    const { neighbors } = nearestNeighbors({
      vectors: VECTORS,
      dimensions: 3,
      k: 2,
      minCosine: 0.5,
    });

    expect(ranked(neighbors)).toStrictEqual([
      ["a", ["b", "c"]],
      ["b", ["a", "c"]],
      ["c", ["a", "b"]],
      ["d", ["a", "b"]],
      ["e", ["d"]],
    ]);
    expect(Array.map(HashMap.unsafeGet(neighbors, "d"), ({ cosine }) => cosine)).toStrictEqual([
      expect.closeTo(0.8, 12),
      expect.closeTo(0.8, 12),
    ]);
  });

  it("returns the same neighbors whatever order the vectors arrive in", () => {
    const options = { dimensions: 3, k: 3, minCosine: 0.1 };

    const forward = nearestNeighbors({ ...options, vectors: VECTORS });
    const backward = nearestNeighbors({ ...options, vectors: Array.reverse(VECTORS) });

    expect(ranked(backward.neighbors)).toStrictEqual(ranked(forward.neighbors));
    expect(HashMap.unsafeGet(backward.neighbors, "e")).toStrictEqual(
      HashMap.unsafeGet(forward.neighbors, "e"),
    );
  });

  it("skips zero vectors and vectors of another width", () => {
    const { neighbors } = nearestNeighbors({
      vectors: [
        { unitKey: "a", vector: [1, 0, 0] },
        { unitKey: "b", vector: [0.9, 0.1, 0] },
        { unitKey: "narrow", vector: [1, 0] },
        { unitKey: "zero", vector: [0, 0, 0] },
      ],
      dimensions: 3,
      k: 8,
      minCosine: 0.55,
    });

    expect(ranked(neighbors)).toStrictEqual([
      ["a", ["b"]],
      ["b", ["a"]],
    ]);
  });

  it("finds nothing when k is below one", () => {
    expect(
      HashMap.size(
        nearestNeighbors({ vectors: VECTORS, dimensions: 3, k: 0, minCosine: 0 }).neighbors,
      ),
    ).toBe(0);
  });

  it("measures the room's mean and spread over every pair, under the floor too", () => {
    const { baseline } = nearestNeighbors({
      vectors: [
        { unitKey: "a", vector: [1, 0, 0] },
        { unitKey: "b", vector: [0.6, 0.8, 0] },
        { unitKey: "c", vector: [0, 1, 0] },
      ],
      dimensions: 3,
      k: 8,
      minCosine: 0.99,
    });

    const { mean, sd } = Option.getOrThrow(baseline);

    expect(mean).toBeCloseTo((0.6 + 0 + 0.8) / 3, 12);
    expect(sd).toBeCloseTo(Math.sqrt((0.36 + 0 + 0.64) / 3 - (1.4 / 3) ** 2), 12);
  });

  it("has no baseline for fewer than two pairs or a room where every pair is alike", () => {
    const options = { dimensions: 3, k: 8, minCosine: 0.5 };

    expect(
      nearestNeighbors({
        ...options,
        vectors: [
          { unitKey: "a", vector: [1, 0, 0] },
          { unitKey: "b", vector: [0, 1, 0] },
        ],
      }).baseline,
    ).toStrictEqual(Option.none());
    expect(
      nearestNeighbors({
        ...options,
        vectors: [
          { unitKey: "a", vector: [1, 0, 0] },
          { unitKey: "b", vector: [1, 0, 0] },
          { unitKey: "c", vector: [2, 0, 0] },
        ],
      }).baseline,
    ).toStrictEqual(Option.none());
  });
});
