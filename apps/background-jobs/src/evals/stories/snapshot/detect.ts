import type { UnitEmbeddings } from "#evals/stories/corpus/types";
import type { JudgeCallRecord, ReplayState } from "#evals/stories/themes/types";
import type { CandidateStory, SourceLabel } from "#stories/assign/types";
import type {
  DetectionCluster,
  DetectionRoom,
  StoryCreationCandidate,
} from "#stories/themes/types";
import type { LoadedStoryUnit, StoryUnitDraft } from "#stories/units/types";
import { StoryAudience } from "@reintersect/effect/schema";
import { Array, Clock, Effect, Either, HashMap, HashSet, Option } from "effect";
import { corpusThemeJudgeClusters } from "#evals/stories/corpus/judgeInput";
import { applyJudgedCluster, applyMatchedCluster } from "#evals/stories/themes/apply";
import { createReplayStories } from "#evals/stories/themes/lifecycle";
import { liveThemeJudgeStage } from "#evals/stories/themes/liveJudge";
import { replayRoomOrder } from "#evals/stories/themes/replay";
import {
  EMPTY_REPLAY_STATE,
  replayJudgeStories,
  storyCentroid,
  visibleStories,
  withReplayState,
} from "#evals/stories/themes/state";
import { detectionClusters } from "#stories/themes/clusters";
import { mergeCreations } from "#stories/themes/creations";
import { roomPrivacy } from "#stories/themes/judgeInput";
import { STORY_THEME_MAX_CLUSTERS, themeJudgePrompt } from "#stories/themes/judgePrompt";
import { matchCluster } from "#stories/themes/match";
import { loadDetectionRoom } from "#stories/themes/room";
import { ClusterMatch } from "#stories/themes/types";

export const SNAPSHOT_DETECTION_WEEK = 1;

interface SnapshotContext {
  readonly organizationId: string;
  readonly labels: HashMap.HashMap<string, SourceLabel>;
  readonly drafts: HashMap.HashMap<string, StoryUnitDraft>;
}

interface Tally {
  readonly state: ReplayState;
  readonly creations: ReadonlyArray<StoryCreationCandidate>;
}

interface JudgeBatchOptions {
  readonly context: SnapshotContext;
  readonly room: DetectionRoom;
  readonly batch: ReadonlyArray<DetectionCluster>;
  readonly judgedAt: Date;
}

const judgeBatch = Effect.fn("evals.stories.snapshot.judgeBatch")(function* (
  tally: Tally,
  { context, room, batch, judgedAt }: JudgeBatchOptions,
) {
  const entries = corpusThemeJudgeClusters({ room, clusters: batch, labels: context.labels });

  if (!Array.isNonEmptyReadonlyArray(entries)) return tally;

  const request = {
    organizationId: context.organizationId,
    clusters: Array.map(entries, ({ judged }) => judged),
    stories: replayJudgeStories({
      state: tally.state,
      roomGate: room.gate,
      drafts: context.drafts,
      labels: context.labels,
      storyIds: Array.dedupe(Array.flatMap(entries, ({ judged }) => judged.storyIds)),
    }),
    privacy: roomPrivacy(room.gate),
  };
  const prompt = themeJudgePrompt(request);
  const answer = yield* liveThemeJudgeStage.judge(request);
  const call: JudgeCallRecord = {
    week: SNAPSHOT_DETECTION_WEEK,
    roomKey: room.roomKey,
    clusters: entries.length,
    promptChars: prompt.instructions.length + prompt.user.length,
    ...Either.match(answer, {
      onLeft: ({ model, costUsd, reason }) => ({
        model,
        costUsd,
        latencyMs: 0,
        repaired: false,
        failed: true,
        reason,
      }),
      onRight: ({ model, costUsd, latencyMs, repaired }) => ({
        model,
        costUsd,
        latencyMs,
        repaired,
        failed: false,
        reason: null,
      }),
    }),
  };
  const byFirstUnit = HashMap.fromIterable(
    Array.map(
      entries,
      ({ cluster, judged }) => [Array.headNonEmpty(judged.units).id, cluster] as const,
    ),
  );
  const results = Either.match(answer, { onLeft: () => [], onRight: ({ clusters }) => clusters });

  return Array.reduce(
    results,
    { ...tally, state: { ...tally.state, calls: [...tally.state.calls, call] } },
    (current, result): Tally =>
      Option.match(HashMap.get(byFirstUnit, Array.headNonEmpty(result.cluster.units).id), {
        onNone: () => current,
        onSome: (cluster) => {
          const applied = applyJudgedCluster(current.state, {
            room,
            cluster,
            result,
            week: SNAPSHOT_DETECTION_WEEK,
            judgedAt,
          });

          return { state: applied.state, creations: [...current.creations, ...applied.creations] };
        },
      }),
  );
});

const roomEmbeddings = (room: DetectionRoom): UnitEmbeddings =>
  HashMap.filterMap(room.units, ({ features }) => features.embedding);

interface CandidatesOptions {
  readonly state: ReplayState;
  readonly room: DetectionRoom;
  readonly embeddings: UnitEmbeddings;
}

export const snapshotCandidates = ({ state, room, embeddings }: CandidatesOptions) =>
  Array.filterMap(visibleStories(state), (story) =>
    Option.liftPredicate(
      {
        storyId: story.storyId,
        state: story.standing,
        audience: story.audience,
        activeUnitKeys: HashSet.fromIterable(story.unitKeys),
        removedUnitKeys: HashSet.empty<string>(),
        centroid: storyCentroid(story, embeddings),
      } satisfies CandidateStory,
      () =>
        StoryAudience.$match(story.audience, {
          Workspace: () => true,
          Gated: ({ gate }) => Option.contains(room.gate, gate),
        }),
    ),
  );

interface DetectionTally {
  readonly state: ReplayState;
  readonly embeddings: UnitEmbeddings;
}

interface RunRoomOptions {
  readonly context: SnapshotContext;
  readonly roomKey: string;
  readonly nowMs: number;
}

const runRoom = Effect.fn("evals.stories.snapshot.room")(function* (
  tally: DetectionTally,
  { context, roomKey, nowMs }: RunRoomOptions,
) {
  const loaded = yield* loadDetectionRoom({
    organizationId: context.organizationId,
    roomKey,
    rejudge: [],
  });
  const embeddings = HashMap.union(tally.embeddings, roomEmbeddings(loaded));
  const { state } = tally;
  const room = withReplayState({
    room: { ...loaded, candidates: snapshotCandidates({ state, room: loaded, embeddings }) },
    state,
    embeddings,
  });
  const judgedAt = new Date(nowMs);
  const matches = Array.map(detectionClusters(room, nowMs), (cluster) => ({
    cluster,
    match: matchCluster({ cluster, stories: room.candidates }),
  }));
  const where = { room, week: SNAPSHOT_DETECTION_WEEK, judgedAt };
  const matched: Tally = {
    state: Array.reduce(matches, state, (current, { cluster, match }) =>
      applyMatchedCluster(current, { ...where, cluster, match }),
    ),
    creations: [],
  };
  const toJudge = Array.filterMap(matches, ({ cluster, match }) =>
    Option.liftPredicate(cluster, () => ClusterMatch.$is("Judge")(match)),
  );

  const judged = yield* Effect.reduce(
    Array.chunksOf(toJudge, STORY_THEME_MAX_CLUSTERS),
    matched,
    (current, batch) => judgeBatch(current, { context, room, batch, judgedAt }),
  );

  return {
    state: createReplayStories(judged.state, {
      room,
      week: SNAPSHOT_DETECTION_WEEK,
      creations: mergeCreations(judged.creations),
    }),
    embeddings,
  } satisfies DetectionTally;
});

export interface SnapshotDetectionOptions {
  readonly organizationId: string;
  readonly units: ReadonlyArray<LoadedStoryUnit>;
  readonly labels: HashMap.HashMap<string, SourceLabel>;
}

export const snapshotDetection = Effect.fn("evals.stories.snapshot.detect")(function* ({
  organizationId,
  units,
  labels,
}: SnapshotDetectionOptions) {
  const nowMs = yield* Clock.currentTimeMillis;
  const context: SnapshotContext = {
    organizationId,
    labels,
    drafts: HashMap.fromIterable(
      Array.map(units, ({ draft }) => [draft.sourceKey, draft] as const),
    ),
  };
  const start: DetectionTally = { state: EMPTY_REPLAY_STATE, embeddings: HashMap.empty() };

  const detected = yield* Effect.reduce(replayRoomOrder(units), start, (tally, roomKey) =>
    runRoom(tally, { context, roomKey, nowMs }),
  );

  return detected.state;
});
