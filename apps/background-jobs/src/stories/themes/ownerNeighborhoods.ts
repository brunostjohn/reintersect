import type { RoomNeighborhoodsOptions } from "./edges.ts";
import type { UnitDirection } from "./knn.ts";
import type { PairContext, UnitFeatures } from "./pairEdges.ts";
import type { StoryGraphEdge, StoryNeighbor } from "./types.ts";
import { Array, Effect, HashMap, HashSet, Number, Option, Order, pipe } from "effect";
import { nearestWeightsOf, STORY_KNN_NEIGHBORS, semanticWeightOf } from "./edges.ts";
import { cosineBaseline } from "./moments.ts";
import { ownerRankingOf, ranksAmongNearest } from "./ownerKnn.ts";
import { linkSignalsOf, pairEdge, storyRoomOf } from "./pairEdges.ts";
import { flatMapPaused } from "./slices.ts";
import { STORY_EMBEDDING_DIMENSIONS } from "./types.ts";

export interface StoryOwnerNeighborhoodsOptions extends RoomNeighborhoodsOptions {
  readonly owners: ReadonlyArray<string>;
}

interface OwnerRow {
  readonly cosines: Float64Array;
  readonly order: ReadonlyArray<number>;
  readonly ranking: ReadonlyArray<StoryNeighbor>;
  readonly nearestKeys: HashSet.HashSet<string>;
}

interface OwnerPairOptions {
  readonly context: PairContext;
  readonly directions: ReadonlyArray<UnitDirection>;
  readonly positions: HashMap.HashMap<string, number>;
  readonly rows: HashMap.HashMap<string, OwnerRow>;
  readonly minCosine: number;
  readonly owner: UnitFeatures;
  readonly unit: UnitFeatures;
}

const byFeatureKey = Order.mapInput(Order.string, (unit: UnitFeatures) => unit.unitKey);

const byEndpoints = Order.combine(
  Order.mapInput(Order.string, (edge: StoryGraphEdge) => edge.source),
  Order.mapInput(Order.string, (edge: StoryGraphEdge) => edge.target),
);

const sameWeight = Option.getEquivalence(Number.Equivalence);

const weightOf = (edge: Option.Option<StoryGraphEdge>) => Option.map(edge, ({ weight }) => weight);

const ownerPair = ({
  context,
  directions,
  positions,
  rows,
  minCosine,
  owner,
  unit,
}: OwnerPairOptions) => {
  const [left, right] = Array.sort([owner, unit], byFeatureKey);
  const links = linkSignalsOf({ context, low: left.unitKey, high: right.unitKey });
  const edgeWith = (neighborCosine: Option.Option<number>) =>
    pairEdge({ context, left, right, signals: { ...links, neighborCosine } });

  return pipe(
    Option.all({
      row: HashMap.get(rows, owner.unitKey),
      position: HashMap.get(positions, unit.unitKey),
    }),
    Option.filter(({ row, position }) => row.cosines[position] >= minCosine),
    Option.match({
      onNone: () => ({ edge: edgeWith(Option.none()), scanned: 0 }),
      onSome: ({ row, position }) => {
        const similarity = row.cosines[position];
        const withCosine = edgeWith(Option.some(similarity));
        const without = edgeWith(Option.none());

        if (HashSet.has(row.nearestKeys, unit.unitKey)) return { edge: withCosine, scanned: 0 };
        if (sameWeight(weightOf(withCosine), weightOf(without)))
          return { edge: without, scanned: 0 };

        const reverse = Option.match(HashMap.get(rows, unit.unitKey), {
          onSome: (unitRow) => ({
            ranks: HashSet.has(unitRow.nearestKeys, owner.unitKey),
            scanned: 0,
          }),
          onNone: () =>
            ranksAmongNearest({
              units: directions,
              position,
              candidate: { unitKey: owner.unitKey, cosine: similarity },
              order: row.order,
              k: STORY_KNN_NEIGHBORS,
            }),
        });

        return { edge: reverse.ranks ? withCosine : without, scanned: reverse.scanned };
      },
    }),
  );
};

export const storyOwnerNeighborhoods = Effect.fn("stories.themes.ownerNeighborhoods")(function* ({
  signals,
  semantic,
  nearestCount,
  owners,
  pause,
}: StoryOwnerNeighborhoodsOptions) {
  const room = storyRoomOf(signals);

  const ownerKeys = HashSet.fromIterable(owners);
  const baseline = yield* Effect.if(semantic.roomRelative, {
    onTrue: () =>
      cosineBaseline({ units: room.directions, dimensions: STORY_EMBEDDING_DIMENSIONS, pause }),
    onFalse: () => Effect.succeedNone,
  });
  const context: PairContext = { ...room, semanticOf: semanticWeightOf(baseline) };
  const positions = HashMap.fromIterable(
    Array.map(room.directions, ({ unitKey }, position) => [unitKey, position] as const),
  );
  const ownerPositions = Array.filterMap(room.directions, ({ unitKey }, position) =>
    Option.liftPredicate(position, () => HashSet.has(ownerKeys, unitKey)),
  );
  const ownerFeatures = Array.filter(room.features, ({ unitKey }) =>
    HashSet.has(ownerKeys, unitKey),
  );
  const rows = HashMap.fromIterable(
    yield* flatMapPaused(ownerPositions, {
      expand: (position) => {
        const { cosines, order, ranking } = ownerRankingOf({
          units: room.directions,
          position,
          k: Math.max(STORY_KNN_NEIGHBORS, nearestCount),
          minCosine: semantic.knnMinCosine,
        });
        const nearestKeys = HashSet.fromIterable(
          Array.map(Array.take(ranking, STORY_KNN_NEIGHBORS), ({ unitKey }) => unitKey),
        );

        return [
          [
            Array.unsafeGet(room.directions, position).unitKey,
            { cosines, order, ranking, nearestKeys } satisfies OwnerRow,
          ] as const,
        ];
      },
      pause,
    }),
  );
  const paired = yield* flatMapPaused(ownerFeatures, {
    expand: (owner) =>
      Array.map(
        Array.filter(room.features, ({ unitKey }) => unitKey !== owner.unitKey),
        (unit) =>
          ownerPair({
            context,
            directions: room.directions,
            positions,
            rows,
            minCosine: semantic.knnMinCosine,
            owner,
            unit,
          }),
      ),
    pause,
  });

  yield* Effect.annotateCurrentSpan({
    "stories.themes.owner_room_units": room.units.length,
    "stories.themes.owner_rows": HashMap.size(rows),
    "stories.themes.owner_reverse_scanned": Number.sumAll(
      Array.map(paired, ({ scanned }) => scanned),
    ),
  });

  return {
    graph: {
      nodes: Array.map(room.units, ({ unitKey }) => unitKey),
      edges: pipe(
        Array.getSomes(Array.map(paired, ({ edge }) => edge)),
        Array.sort(byEndpoints),
        Array.dedupeAdjacentWith(
          (left, right) => left.source === right.source && left.target === right.target,
        ),
      ),
    },
    nearest: HashMap.map(rows, ({ ranking }) =>
      nearestWeightsOf({ ranked: ranking, nearestCount, semanticOf: context.semanticOf }),
    ),
  };
});
