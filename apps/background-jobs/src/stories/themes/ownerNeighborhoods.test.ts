import type { StoryGraphEdge, StorySemanticBar } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, HashMap, HashSet, Option } from "effect";
import {
  STORY_ASSIGN_SEMANTIC,
  STORY_DETECTION_SEMANTIC,
  STORY_KNN_NEIGHBORS,
  storyRoomNeighborhoods,
} from "./edges.ts";
import { nearestNeighbors } from "./knn.ts";
import { storyOwnerNeighborhoods } from "./ownerNeighborhoods.ts";
import { ROOM_OWNERS, ROOM_SIGNALS, ROOM_VECTORS } from "./testFixtures.ts";
import { STORY_EMBEDDING_DIMENSIONS } from "./types.ts";

const NEAREST_COUNT = 10;

const OWNER_KEYS = HashSet.fromIterable(ROOM_OWNERS);

const touchesOwner = ({ source, target }: StoryGraphEdge) =>
  HashSet.has(OWNER_KEYS, source) || HashSet.has(OWNER_KEYS, target);

const endpoints = (edges: ReadonlyArray<StoryGraphEdge>) =>
  Array.map(edges, ({ source, target }) => `${source} ${target}`);

const bothPaths = (semantic: StorySemanticBar) =>
  Effect.gen(function* () {
    const full = storyRoomNeighborhoods({
      signals: ROOM_SIGNALS,
      semantic,
      nearestCount: NEAREST_COUNT,
    });
    const owned = yield* storyOwnerNeighborhoods({
      signals: ROOM_SIGNALS,
      semantic,
      nearestCount: NEAREST_COUNT,
      owners: ROOM_OWNERS,
      pause: Effect.void,
    });

    const nearestOf = (nearest: typeof full.nearest, owner: string) =>
      Option.getOrElse(HashMap.get(nearest, owner), () => []);

    return {
      expectedEdges: Array.filter(full.graph.edges, touchesOwner),
      ownedEdges: owned.graph.edges,
      expectedNearest: Array.map(ROOM_OWNERS, (owner) => nearestOf(full.nearest, owner)),
      ownedNearest: Array.map(ROOM_OWNERS, (owner) => nearestOf(owned.nearest, owner)),
      nodes: [full.graph.nodes, owned.graph.nodes],
    };
  });

describe("storyOwnerNeighborhoods", () => {
  it.effect("covers owner edges that only the other unit's nearest neighbours create", () =>
    Effect.gen(function* () {
      const { ownedEdges } = yield* bothPaths(STORY_DETECTION_SEMANTIC);

      const top = HashMap.map(
        nearestNeighbors({
          vectors: ROOM_VECTORS,
          dimensions: STORY_EMBEDDING_DIMENSIONS,
          k: STORY_KNN_NEIGHBORS,
          minCosine: STORY_DETECTION_SEMANTIC.knnMinCosine,
        }).neighbors,
        (ranked) => HashSet.fromIterable(Array.map(ranked, ({ unitKey }) => unitKey)),
      );
      const ranks = (unitKey: string, neighbor: string) =>
        HashSet.has(
          Option.getOrElse(HashMap.get(top, unitKey), () => HashSet.empty<string>()),
          neighbor,
        );

      const reverseOnly = Array.filter(
        ownedEdges,
        ({ source, target }) =>
          (source === "conv:hub" && ranks(target, source) && !ranks(source, target)) ||
          (target === "conv:hub" && ranks(source, target) && !ranks(target, source)),
      );

      expect(reverseOnly.length).toBeGreaterThan(0);
    }),
  );

  it.effect("matches the full room computation exactly for the owners when assigning", () =>
    Effect.gen(function* () {
      const { expectedEdges, ownedEdges, expectedNearest, ownedNearest, nodes } =
        yield* bothPaths(STORY_ASSIGN_SEMANTIC);

      expect(expectedEdges.length).toBeGreaterThan(ROOM_OWNERS.length);
      expect(ownedEdges).toStrictEqual(expectedEdges);
      expect(ownedNearest).toStrictEqual(expectedNearest);
      expect(nodes[1]).toStrictEqual(nodes[0]);
    }),
  );

  it.effect(
    "matches the full room computation for the owners with the room-relative bar, to float precision",
    () =>
      Effect.gen(function* () {
        const { expectedEdges, ownedEdges, expectedNearest, ownedNearest } =
          yield* bothPaths(STORY_DETECTION_SEMANTIC);

        expect(endpoints(ownedEdges)).toStrictEqual(endpoints(expectedEdges));
        expect(
          Array.every(
            Array.zip(ownedEdges, expectedEdges),
            ([owned, expected]) => Math.abs(owned.weight - expected.weight) < 1e-9,
          ),
        ).toBe(true);
        expect(
          Array.map(ownedNearest, (ranked) => Array.map(ranked, ({ unitKey }) => unitKey)),
        ).toStrictEqual(
          Array.map(expectedNearest, (ranked) => Array.map(ranked, ({ unitKey }) => unitKey)),
        );
        expect(
          Array.every(
            Array.zip(Array.flatten(ownedNearest), Array.flatten(expectedNearest)),
            ([owned, expected]) => Math.abs(owned.weight - expected.weight) < 1e-9,
          ),
        ).toBe(true);
      }),
  );

  it.effect(
    "gives an owner outside the room nothing and an owner without an embedding only its non-semantic edges",
    () =>
      Effect.gen(function* () {
        const { ownedEdges, ownedNearest } = yield* bothPaths(STORY_DETECTION_SEMANTIC);

        const silentEdges = Array.filter(
          ownedEdges,
          ({ source, target }) => source === "conv:silent" || target === "conv:silent",
        );

        expect(
          Array.some(
            ownedEdges,
            ({ source, target }) => source === "conv:missing" || target === "conv:missing",
          ),
        ).toBe(false);
        expect(silentEdges.length).toBeGreaterThan(0);
        expect(Array.get(ownedNearest, ROOM_OWNERS.indexOf("conv:silent"))).toStrictEqual(
          Option.some([]),
        );
      }),
  );
});
