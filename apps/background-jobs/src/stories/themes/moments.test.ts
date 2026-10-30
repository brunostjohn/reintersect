import type { StoryUnitVector } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { STORY_DETECTION_KNN_MIN_COSINE } from "./edges.ts";
import { nearestNeighbors, unitDirectionsOf } from "./knn.ts";
import { cosineBaseline } from "./moments.ts";
import { ROOM_VECTORS } from "./testFixtures.ts";
import { STORY_EMBEDDING_DIMENSIONS } from "./types.ts";

interface BaselinesOptions {
  readonly vectors: ReadonlyArray<StoryUnitVector>;
  readonly dimensions: number;
}

const baselines = ({ vectors, dimensions }: BaselinesOptions) =>
  Effect.map(
    cosineBaseline({
      units: unitDirectionsOf(vectors, dimensions),
      dimensions,
      pause: Effect.void,
    }),
    (moments) => ({
      moments,
      pairwise: nearestNeighbors({
        vectors,
        dimensions,
        k: 0,
        minCosine: STORY_DETECTION_KNN_MIN_COSINE,
      }).baseline,
    }),
  );

describe("cosineBaseline", () => {
  it.effect("matches the all-pairs mean and spread of a room's cosines", () =>
    Effect.gen(function* () {
      const { moments, pairwise } = yield* baselines({
        vectors: ROOM_VECTORS,
        dimensions: STORY_EMBEDDING_DIMENSIONS,
      });

      const expected = Option.getOrThrow(pairwise);
      const actual = Option.getOrThrow(moments);

      expect(actual.mean).toBeCloseTo(expected.mean, 12);
      expect(actual.sd).toBeCloseTo(expected.sd, 12);
      expect(expected.sd).toBeGreaterThan(0.05);
    }),
  );

  it.effect("matches on a small room in a few dimensions", () =>
    Effect.gen(function* () {
      const { moments, pairwise } = yield* baselines({
        vectors: [
          { unitKey: "d", vector: [0.8, 0.6, 0] },
          { unitKey: "a", vector: [1, 0, 0] },
          { unitKey: "e", vector: [0, 1, 0] },
          { unitKey: "c", vector: [2, 0, 0] },
          { unitKey: "b", vector: [0.3, 0.2, 0.9] },
        ],
        dimensions: 3,
      });

      const expected = Option.getOrThrow(pairwise);
      const actual = Option.getOrThrow(moments);

      expect(actual.mean).toBeCloseTo(expected.mean, 12);
      expect(actual.sd).toBeCloseTo(expected.sd, 12);
    }),
  );

  it.effect("has no baseline for fewer than three units or when every pair is alike", () =>
    Effect.gen(function* () {
      const pair = yield* baselines({
        vectors: [
          { unitKey: "a", vector: [1, 0, 0] },
          { unitKey: "b", vector: [0, 1, 0] },
        ],
        dimensions: 3,
      });
      const alike = yield* baselines({
        vectors: [
          { unitKey: "a", vector: [1, 0, 0] },
          { unitKey: "b", vector: [2, 0, 0] },
          { unitKey: "c", vector: [3, 0, 0] },
        ],
        dimensions: 3,
      });

      expect(pair).toStrictEqual({ moments: Option.none(), pairwise: Option.none() });
      expect(alike).toStrictEqual({ moments: Option.none(), pairwise: Option.none() });
    }),
  );
});
