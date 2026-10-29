import type { DetectionCluster, DetectionRoom, StoryUnitJudgement } from "./types.ts";
import { Array, Duration, HashMap, Option } from "effect";
import {
  candidateClusters,
  chooseResolution,
  detectStoryCommunities,
  STORY_RESOLUTION_START,
  STORY_RESOLUTIONS,
  STORY_STABILITY_SEEDS,
  storyCommunitySizeCap,
  storyRoomSeed,
} from "./communities.ts";
import { meanVector } from "./match.ts";

export const STORY_REJUDGE_AFTER = Duration.days(14);

export const STORY_REJUDGE_GROWTH = 2;

interface JudgedRecentlyOptions {
  readonly judgement: Option.Option<StoryUnitJudgement>;
  readonly clusterSize: number;
  readonly nowMs: number;
}

const judgedRecently = ({ judgement, clusterSize, nowMs }: JudgedRecentlyOptions) =>
  Option.exists(
    judgement,
    ({ unitCount, judgedAt }) =>
      nowMs - judgedAt.getTime() < Duration.toMillis(STORY_REJUDGE_AFTER) &&
      clusterSize < unitCount + STORY_REJUDGE_GROWTH,
  );

export const detectionClusters = (room: DetectionRoom, nowMs: number) => {
  const { nodes } = room.graph;

  if (!Array.isNonEmptyReadonlyArray(nodes)) return [];

  const seed = storyRoomSeed(room.roomKey);
  const { resolution } = chooseResolution({
    ...room.graph,
    candidates: STORY_RESOLUTIONS,
    start: STORY_RESOLUTION_START,
    seeds: STORY_STABILITY_SEEDS,
    seed,
  });
  const partition = detectStoryCommunities({
    ...room.graph,
    resolution,
    seed,
    maxCommunitySize: storyCommunitySizeCap(nodes.length),
  });

  const pruned = Array.filterMap(candidateClusters(partition, room.meta), (community) =>
    Option.liftPredicate(
      Array.filter(
        community,
        (unitKey) =>
          !judgedRecently({
            judgement: Option.flatMap(HashMap.get(room.units, unitKey), (unit) => unit.judgement),
            clusterSize: community.length,
            nowMs,
          }),
      ),
      Array.isNonEmptyArray,
    ),
  );

  return Array.map(
    candidateClusters(pruned, room.meta),
    (unitKeys): DetectionCluster => ({
      unitKeys,
      centroid: meanVector(
        Array.filterMap(unitKeys, (unitKey) =>
          Option.flatMap(HashMap.get(room.units, unitKey), ({ unit }) => unit.embedding),
        ),
      ),
    }),
  );
};
