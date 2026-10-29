import type {
  CandidateStory,
  CascadeEdge,
  CascadeUnit,
  RoomVectors,
  UnitNeighborhood,
} from "./types.ts";
import { Array, HashMap, HashSet, Number, Option, Order, pipe } from "effect";
import { STORY_DETECTION_SEMANTIC, semanticWeightOf } from "#stories/themes/edges";
import { cosine } from "#stories/themes/knn";
import { audienceRoomKey } from "./rows.ts";
import { STORY_ASSIGN_VOTE_NEIGHBORS, STORY_ASSIGN_VOTE_PRIOR } from "./thresholds.ts";

interface RoomNeighbor {
  readonly unitKey: string;
  readonly similarity: number;
}

const voteWeight = ({ weight, link }: CascadeEdge) => (link === "none" ? weight : 1);

const byVoteWeight = Order.combine(
  Order.mapInput(Order.reverse(Order.number), voteWeight),
  Order.mapInput(Order.string, (edge: CascadeEdge) => edge.unitKey),
);

const bySimilarity = Order.combine(
  Order.mapInput(Order.reverse(Order.number), (neighbor: RoomNeighbor) => neighbor.similarity),
  Order.mapInput(Order.string, (neighbor: RoomNeighbor) => neighbor.unitKey),
);

export const neighborhoodOf = (edges: ReadonlyArray<CascadeEdge>) => {
  const closest = pipe(edges, Array.sort(byVoteWeight), Array.take(STORY_ASSIGN_VOTE_NEIGHBORS));

  return {
    closest,
    total: Number.sumAll(Array.map(closest, voteWeight)) + STORY_ASSIGN_VOTE_PRIOR,
  } satisfies UnitNeighborhood;
};

export const nearestInRoom = (vector: ReadonlyArray<number>, room: RoomVectors) => {
  const weightOf = semanticWeightOf(room.baseline);

  return pipe(
    room.units,
    Array.filterMap(({ unitKey, vector: other }) =>
      Option.map(cosine(vector, other), (similarity): RoomNeighbor => ({ unitKey, similarity })),
    ),
    Array.filter(({ similarity }) => similarity >= STORY_DETECTION_SEMANTIC.knnMinCosine),
    Array.sort(bySimilarity),
    Array.take(STORY_ASSIGN_VOTE_NEIGHBORS),
    Array.filterMap(({ unitKey, similarity }) =>
      Option.map(
        Option.liftPredicate(weightOf(similarity), (weight) => weight > 0),
        (weight): CascadeEdge => ({ unitKey, weight, link: "none" }),
      ),
    ),
  );
};

export const crossNeighborhoodsOf = (
  unit: CascadeUnit,
  crossRooms: HashMap.HashMap<string, RoomVectors>,
) =>
  Option.match(unit.embedding, {
    onNone: () => HashMap.empty<string, UnitNeighborhood>(),
    onSome: (vector) =>
      HashMap.map(
        crossRooms,
        (room): UnitNeighborhood => neighborhoodOf(nearestInRoom(vector, room)),
      ),
  });

export const voteFor = (neighborhood: UnitNeighborhood, story: CandidateStory) =>
  Number.sumAll(
    Array.filterMap(neighborhood.closest, (edge) =>
      Option.liftPredicate(voteWeight(edge), () => HashSet.has(story.activeUnitKeys, edge.unitKey)),
    ),
  ) / neighborhood.total;

interface StoryVoteOptions {
  readonly neighborhood: UnitNeighborhood;
  readonly crossNeighborhoods: HashMap.HashMap<string, UnitNeighborhood>;
  readonly story: CandidateStory;
}

export const storyVoteOf = ({ neighborhood, crossNeighborhoods, story }: StoryVoteOptions) =>
  Math.max(
    voteFor(neighborhood, story),
    Option.match(HashMap.get(crossNeighborhoods, audienceRoomKey(story.audience)), {
      onNone: () => 0,
      onSome: (storyRoom) => voteFor(storyRoom, story),
    }),
  );

export const unitCosine = (unit: CascadeUnit, centroid: Option.Option<ReadonlyArray<number>>) =>
  Option.flatMap(Option.all([unit.embedding, centroid]), ([embedding, center]) =>
    cosine(embedding, center),
  );

interface LiftOptions {
  readonly unit: CascadeUnit;
  readonly story: CandidateStory;
  readonly centroidMedians: HashMap.HashMap<string, number>;
}

export const liftOf = ({ unit, story, centroidMedians }: LiftOptions) =>
  Option.map(
    Option.all([unitCosine(unit, story.centroid), HashMap.get(centroidMedians, story.storyId)]),
    ([unitToCentroid, median]) => unitToCentroid - median,
  );

const medianOf = (values: ReadonlyArray<number>) => {
  const sorted = Array.sort(values, Order.number);
  const upper = Math.floor(sorted.length / 2);
  const lower = sorted.length % 2 === 0 ? upper - 1 : upper;

  return Option.map(
    Option.all([Array.get(sorted, lower), Array.get(sorted, upper)]),
    ([low, high]) => (low + high) / 2,
  );
};

interface CentroidMediansOptions {
  readonly ownVectors: ReadonlyArray<ReadonlyArray<number>>;
  readonly crossRooms: HashMap.HashMap<string, RoomVectors>;
  readonly candidates: ReadonlyArray<CandidateStory>;
}

export const centroidMediansOf = ({ ownVectors, crossRooms, candidates }: CentroidMediansOptions) =>
  HashMap.fromIterable(
    Array.filterMap(candidates, ({ storyId, audience, centroid }) => {
      const roomVectors = Option.match(HashMap.get(crossRooms, audienceRoomKey(audience)), {
        onNone: () => ownVectors,
        onSome: ({ units }) => Array.map(units, ({ vector }) => vector),
      });

      return pipe(
        centroid,
        Option.flatMap((center) =>
          medianOf(Array.getSomes(Array.map(roomVectors, (vector) => cosine(vector, center)))),
        ),
        Option.map((median) => [storyId, median] as const),
      );
    }),
  );
