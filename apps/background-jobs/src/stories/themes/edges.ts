import type { PairContext, PairIndex, UnitFeatures } from "./pairEdges.ts";
import type { EdgeSignals, StoryCosineBaseline, StoryNeighbor, StorySemanticBar } from "./types.ts";
import { Array, Effect, HashMap, Option } from "effect";
import { EMPTY_PAIR_SCAN, nearestOf, scanPairsFrom } from "./knn.ts";
import { clipWeight, pairEdge, pairIndexOf, partnersOf, storyRoomOf } from "./pairEdges.ts";
import { flatMapPaused, foldPaused } from "./slices.ts";

export const STORY_KNN_NEIGHBORS = 8;

export const STORY_KNN_MIN_COSINE = 0.55;

export const STORY_DETECTION_KNN_MIN_COSINE = 0.4;

export const STORY_SEMANTIC_ROOM_FLOOR_SD = 1.3;

export const STORY_SEMANTIC_ROOM_SPAN_SD = 2.5;

export const STORY_ASSIGN_SEMANTIC = {
  knnMinCosine: STORY_KNN_MIN_COSINE,
  roomRelative: false,
} satisfies StorySemanticBar;

export const STORY_DETECTION_SEMANTIC = {
  knnMinCosine: STORY_DETECTION_KNN_MIN_COSINE,
  roomRelative: true,
} satisfies StorySemanticBar;

const SEMANTIC_COSINE_FLOOR = 0.5;

const SEMANTIC_COSINE_SPAN = 0.5;

export interface NearestWeightsOptions {
  readonly ranked: ReadonlyArray<StoryNeighbor>;
  readonly nearestCount: number;
  readonly semanticOf: (cosine: number) => number;
}

export interface StoryRoomNeighborhoodsOptions {
  readonly signals: EdgeSignals;
  readonly semantic: StorySemanticBar;
  readonly nearestCount: number;
}

export interface RoomNeighborhoodsOptions extends StoryRoomNeighborhoodsOptions {
  readonly pause: Effect.Effect<void>;
}

interface UnitEdgesOptions {
  readonly context: PairContext;
  readonly cosine: PairIndex;
  readonly left: UnitFeatures;
  readonly rights: ReadonlyArray<UnitFeatures>;
}

const absoluteSemanticWeight = (cosine: number) =>
  (cosine - SEMANTIC_COSINE_FLOOR) / SEMANTIC_COSINE_SPAN;

const roomSemanticWeight = (cosine: number, { mean, sd }: StoryCosineBaseline) =>
  ((cosine - mean) / sd - STORY_SEMANTIC_ROOM_FLOOR_SD) / STORY_SEMANTIC_ROOM_SPAN_SD;

export const semanticWeightOf = (room: Option.Option<StoryCosineBaseline>) => (cosine: number) =>
  clipWeight(
    Math.max(
      absoluteSemanticWeight(cosine),
      Option.match(room, {
        onNone: () => 0,
        onSome: (baseline) => roomSemanticWeight(cosine, baseline),
      }),
    ),
  );

const unitEdges = ({ context, cosine, left, rights }: UnitEdgesOptions) => {
  const explicit = partnersOf(context.explicit, left.unitKey);
  const similar = partnersOf(context.similar, left.unitKey);
  const neighbors = partnersOf(cosine, left.unitKey);

  return Array.filterMap(rights, (right) =>
    pairEdge({
      context,
      left,
      right,
      signals: {
        linked: HashMap.has(explicit, right.unitKey),
        similarScore: HashMap.get(similar, right.unitKey),
        neighborCosine: HashMap.get(neighbors, right.unitKey),
      },
    }),
  );
};

export const nearestWeightsOf = ({ ranked, nearestCount, semanticOf }: NearestWeightsOptions) =>
  Array.filterMap(Array.take(ranked, nearestCount), ({ unitKey, cosine }) =>
    Option.map(
      Option.liftPredicate(semanticOf(cosine), (weight) => weight > 0),
      (weight) => ({ unitKey, weight }),
    ),
  );

export const roomNeighborhoods = Effect.fn("stories.themes.roomNeighborhoods")(function* ({
  signals,
  semantic,
  nearestCount,
  pause,
}: RoomNeighborhoodsOptions) {
  const room = storyRoomOf(signals);

  const scan = yield* foldPaused(room.directions, {
    initial: EMPTY_PAIR_SCAN,
    step: scanPairsFrom({
      units: room.directions,
      k: Math.max(STORY_KNN_NEIGHBORS, nearestCount),
      minCosine: semantic.knnMinCosine,
    }),
    pause,
  });
  const { neighbors, baseline } = nearestOf(scan);
  const context: PairContext = {
    ...room,
    semanticOf: semanticWeightOf(Option.filter(baseline, () => semantic.roomRelative)),
  };
  const cosine = pairIndexOf(
    Array.flatMap(Array.fromIterable(neighbors), ([source, ranked]) =>
      Array.map(Array.take(ranked, STORY_KNN_NEIGHBORS), ({ unitKey, cosine: value }) => ({
        source,
        target: unitKey,
        value,
      })),
    ),
  );
  const edges = yield* flatMapPaused(room.features, {
    expand: (left, position) =>
      unitEdges({ context, cosine, left, rights: Array.drop(room.features, position + 1) }),
    pause,
  });

  return {
    graph: { nodes: Array.map(room.units, (unit) => unit.unitKey), edges },
    nearest: HashMap.map(neighbors, (ranked) =>
      nearestWeightsOf({ ranked, nearestCount, semanticOf: context.semanticOf }),
    ),
  };
});

export const storyRoomNeighborhoods = (options: StoryRoomNeighborhoodsOptions) =>
  Effect.runSync(roomNeighborhoods({ ...options, pause: Effect.void }));

export const storyRoomGraph = (
  signals: EdgeSignals,
  semantic: StorySemanticBar = STORY_ASSIGN_SEMANTIC,
) => storyRoomNeighborhoods({ signals, semantic, nearestCount: STORY_KNN_NEIGHBORS }).graph;
