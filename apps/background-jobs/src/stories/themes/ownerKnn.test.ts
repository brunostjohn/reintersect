import { describe, expect, it } from "@effect/vitest";
import { Array, HashMap, Option } from "effect";
import { STORY_DETECTION_KNN_MIN_COSINE, STORY_KNN_NEIGHBORS } from "./edges.ts";
import { nearestNeighbors, unitDirectionsOf } from "./knn.ts";
import { ownerRankingOf, ranksAmongNearest } from "./ownerKnn.ts";
import { ROOM_VECTORS } from "./testFixtures.ts";
import { STORY_EMBEDDING_DIMENSIONS } from "./types.ts";

const K = 10;

const UNITS = unitDirectionsOf(ROOM_VECTORS, STORY_EMBEDDING_DIMENSIONS);

const RANKINGS = nearestNeighbors({
  vectors: ROOM_VECTORS,
  dimensions: STORY_EMBEDDING_DIMENSIONS,
  k: K,
  minCosine: STORY_DETECTION_KNN_MIN_COSINE,
}).neighbors;

const rankingOf = (position: number) =>
  ownerRankingOf({ units: UNITS, position, k: K, minCosine: STORY_DETECTION_KNN_MIN_COSINE });

const topOf = (unitKey: string) =>
  Array.map(
    Array.take(
      Option.getOrElse(HashMap.get(RANKINGS, unitKey), () => []),
      STORY_KNN_NEIGHBORS,
    ),
    (neighbor) => neighbor.unitKey,
  );

describe("ownerRankingOf", () => {
  it("ranks every unit exactly as the all-pairs scan does", () => {
    const mismatched = Array.filter(UNITS, (unit, position) => {
      const expected = Option.getOrElse(HashMap.get(RANKINGS, unit.unitKey), () => []);

      return JSON.stringify(rankingOf(position).ranking) !== JSON.stringify(expected);
    });

    expect(UNITS.length).toBeGreaterThan(50);
    expect(Array.map(mismatched, ({ unitKey }) => unitKey)).toStrictEqual([]);
  });
});

describe("ranksAmongNearest", () => {
  const checks = Array.flatMap(UNITS, (owner, ownerPosition) => {
    const { cosines, order } = rankingOf(ownerPosition);

    return Array.filterMap(UNITS, (unit, position) =>
      Option.liftPredicate(
        {
          owner: owner.unitKey,
          unit: unit.unitKey,
          expected: Array.contains(topOf(unit.unitKey), owner.unitKey),
          actual: ranksAmongNearest({
            units: UNITS,
            position,
            candidate: { unitKey: owner.unitKey, cosine: cosines[position] },
            order,
            k: STORY_KNN_NEIGHBORS,
          }),
          ownerKeepsUnit: Array.contains(topOf(owner.unitKey), unit.unitKey),
        },
        () => position !== ownerPosition && cosines[position] >= STORY_DETECTION_KNN_MIN_COSINE,
      ),
    );
  });

  it("agrees with the all-pairs top 8 for every pair above the kNN floor", () => {
    expect(Array.filter(checks, ({ expected, actual }) => expected !== actual.ranks)).toStrictEqual(
      [],
    );
  });

  it("finds owners ranked by units they do not rank, and stops early when eight units outrank", () => {
    expect(Array.some(checks, ({ expected, ownerKeepsUnit }) => expected && !ownerKeepsUnit)).toBe(
      true,
    );
    expect(
      Array.some(checks, ({ actual }) => !actual.ranks && actual.scanned < UNITS.length - 1),
    ).toBe(true);
  });
});
