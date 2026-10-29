import type { CandidateStory } from "#stories/assign/types";
import type { MatchClusterOptions, PromotionTargetOptions } from "./types.ts";
import { StoryAudience } from "@reintersect/effect/schema";
import { Array, HashSet, Number, Option, Order, pipe } from "effect";
import { atLeast } from "#stories/assign/decide";
import { STORY_SINK_CENTROID_COSINE, STORY_SINK_OVERLAP } from "#stories/assign/thresholds";
import { ClusterMatch } from "./types.ts";

export const STORY_MATCH_JOIN_OVERLAP = 0.6;

export const STORY_PROMOTE_CENTROID_COSINE = 0.88;

export const STORY_PROMOTE_MARGIN = 0.05;

interface ScoredStory {
  readonly storyId: string;
  readonly score: number;
}

const byScoreThenId = Order.combine(
  Order.mapInput(Order.reverse(Order.number), (story: ScoredStory) => story.score),
  Order.mapInput(Order.string, (story: ScoredStory) => story.storyId),
);

export const cosineSimilarity = (left: ReadonlyArray<number>, right: ReadonlyArray<number>) => {
  const norms = Math.hypot(...left) * Math.hypot(...right);

  if (left.length !== right.length || norms === 0) return Option.none<number>();

  return Option.some(Number.sumAll(Array.zipWith(left, right, (a, b) => a * b)) / norms);
};

export const meanVector = (vectors: ReadonlyArray<ReadonlyArray<number>>) =>
  Option.map(Array.head(vectors), (first) => {
    const sameLength = Array.filter(vectors, (vector) => vector.length === first.length);

    return Array.map(
      first,
      (_, index) =>
        Number.sumAll(Array.map(sameLength, (vector) => vector[index])) / sameLength.length,
    );
  });

export const clusterOverlap = (unitKeys: ReadonlyArray<string>, story: CandidateStory) =>
  Array.match(unitKeys, {
    onEmpty: () => 0,
    onNonEmpty: (keys) =>
      Array.filter(keys, (unitKey) => HashSet.has(story.activeUnitKeys, unitKey)).length /
      keys.length,
  });

export const centroidCosine = (
  centroid: Option.Option<ReadonlyArray<number>>,
  story: CandidateStory,
) =>
  Option.getOrElse(
    Option.flatMap(Option.all([centroid, story.centroid]), ([left, right]) =>
      cosineSimilarity(left, right),
    ),
    () => 0,
  );

export const matchCluster = ({ cluster, stories }: MatchClusterOptions) => {
  const joins = pipe(
    stories,
    Array.filter(({ state }) => state === "live"),
    Array.map((story) => ({
      storyId: story.storyId,
      score: clusterOverlap(cluster.unitKeys, story),
    })),
    Array.filter(({ score }) => atLeast(score, STORY_MATCH_JOIN_OVERLAP)),
  );

  const sink = pipe(
    stories,
    Array.filter(({ state }) => state === "dismissed"),
    Array.filterMap((story) => {
      const overlap = clusterOverlap(cluster.unitKeys, story);
      const cosine = centroidCosine(cluster.centroid, story);

      return Option.liftPredicate(
        { storyId: story.storyId, score: Math.max(overlap, cosine) },
        () => atLeast(overlap, STORY_SINK_OVERLAP) || atLeast(cosine, STORY_SINK_CENTROID_COSINE),
      );
    }),
    Array.sort(byScoreThenId),
    Array.head,
  );

  return pipe(
    Option.filter(Array.head(joins), () => joins.length === 1),
    Option.map(ClusterMatch.Join),
    Option.orElse(() => Option.map(sink, ClusterMatch.Absorb)),
    Option.getOrElse(() => ClusterMatch.Judge()),
  );
};

export const promotionTarget = ({ story, workspaceStories }: PromotionTargetOptions) => {
  const ranked = pipe(
    workspaceStories,
    Array.filter(
      (candidate) =>
        candidate.storyId !== story.storyId &&
        candidate.state === "live" &&
        StoryAudience.$is("Workspace")(candidate.audience),
    ),
    Array.filterMap((candidate) =>
      Option.flatMap(Option.all([story.centroid, candidate.centroid]), ([left, right]) =>
        Option.map(cosineSimilarity(left, right), (cosine) => ({
          storyId: candidate.storyId,
          score: cosine,
        })),
      ),
    ),
    Array.sort(byScoreThenId),
  );
  const runnerUp = Option.getOrElse(
    Option.map(Array.get(ranked, 1), ({ score }) => score),
    () => 0,
  );

  return Option.filter(
    Array.head(ranked),
    ({ score }) =>
      atLeast(score, STORY_PROMOTE_CENTROID_COSINE) &&
      atLeast(score - runnerUp, STORY_PROMOTE_MARGIN),
  );
};
