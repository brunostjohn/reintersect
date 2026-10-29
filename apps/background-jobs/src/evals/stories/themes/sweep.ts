import type { StoriesCorpus, UnitEmbeddings } from "#evals/stories/corpus/types";
import type { StoryCommunity } from "#stories/themes/types";
import type { LoadedStoryUnit } from "#stories/units/types";
import { Array, HashMap, Option, pipe } from "effect";
import { corpusDetectionRoom, corpusRoomKeys } from "#evals/stories/corpus/detection";
import { labelAri, mean, meanPairwiseAri } from "#evals/stories/metrics/partition";
import { unitThemes } from "#evals/stories/themes/lifecycle";
import {
  candidateClusters,
  chooseResolution,
  detectStoryCommunities,
  STORY_RESOLUTION_START,
  STORY_RESOLUTIONS,
  STORY_STABILITY_SEEDS,
  storyCommunitySizeCap,
  storyRoomSeed,
} from "#stories/themes/communities";

export const SWEEP_MIN_ROOM_NODES = 4;

export const SWEEP_STABLE_ARI = 0.8;

const DECOY_LABEL_PREFIX = "decoy:";

const communityLabels = (
  nodes: ReadonlyArray<string>,
  partition: ReadonlyArray<StoryCommunity>,
) => {
  const labels = HashMap.fromIterable(
    Array.flatMap(partition, (community, index) =>
      Array.map(community, (unitKey) => [unitKey, `c${index}`] as const),
    ),
  );

  return Array.map(nodes, (unitKey) =>
    Option.getOrElse(HashMap.get(labels, unitKey), () => unitKey),
  );
};

export interface LeidenSweepOptions {
  readonly corpus: StoriesCorpus;
  readonly units: ReadonlyArray<LoadedStoryUnit>;
  readonly embeddings: UnitEmbeddings;
}

export const leidenSweep = ({ corpus, units, embeddings }: LeidenSweepOptions) => {
  const themes = unitThemes(corpus);

  const rooms = Array.filterMap(corpusRoomKeys(units), (roomKey) => {
    const room = corpusDetectionRoom({ corpus, units, roomKey, embeddings });
    const { nodes } = room.graph;

    if (nodes.length < SWEEP_MIN_ROOM_NODES) return Option.none();

    const seed = storyRoomSeed(roomKey);
    const gold = Array.map(nodes, (unitKey) =>
      Option.getOrElse(HashMap.get(themes, unitKey), () => `${DECOY_LABEL_PREFIX}${unitKey}`),
    );

    const resolutions = Array.map(STORY_RESOLUTIONS, (resolution) => {
      const partitions = Array.makeBy(STORY_STABILITY_SEEDS, (offset) =>
        detectStoryCommunities({
          ...room.graph,
          resolution,
          seed: seed + offset,
          maxCommunitySize: storyCommunitySizeCap(nodes.length),
        }),
      );
      const runs = Array.map(partitions, (partition) => communityLabels(nodes, partition));

      return {
        resolution,
        stability: meanPairwiseAri(runs),
        goldAri: labelAri(Array.headNonEmpty(runs), gold),
        communities: Array.headNonEmpty(partitions).length,
        candidateClusters: candidateClusters(Array.headNonEmpty(partitions), room.meta).length,
      };
    });

    return Option.some({
      roomKey,
      nodes: nodes.length,
      edges: room.graph.edges.length,
      chosen: chooseResolution({
        ...room.graph,
        candidates: STORY_RESOLUTIONS,
        start: STORY_RESOLUTION_START,
        seeds: STORY_STABILITY_SEEDS,
        seed,
      }),
      resolutions,
    });
  });

  return {
    rooms,
    byResolution: Array.map(STORY_RESOLUTIONS, (resolution, index) =>
      pipe(
        Array.map(rooms, (room) => ({ nodes: room.nodes, entry: room.resolutions[index] })),
        (entries) => ({
          resolution,
          meanStability: Option.getOrNull(mean(Array.map(entries, ({ entry }) => entry.stability))),
          meanGoldAri: Option.getOrNull(mean(Array.map(entries, ({ entry }) => entry.goldAri))),
          stableRooms: Array.filter(entries, ({ entry }) => entry.stability >= SWEEP_STABLE_ARI)
            .length,
          rooms: entries.length,
        }),
      ),
    ),
  };
};
