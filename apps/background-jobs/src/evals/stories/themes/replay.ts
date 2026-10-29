import type { StoriesCorpus, UnitEmbeddings } from "#evals/stories/corpus/types";
import type {
  JudgeCallRecord,
  ReplayState,
  ThemeJudgeStage,
  ThemeReplayOptions,
} from "#evals/stories/themes/types";
import type { SourceLabel } from "#stories/assign/types";
import type {
  DetectionCluster,
  DetectionRoom,
  StoryCreationCandidate,
} from "#stories/themes/types";
import type { LoadedStoryUnit, StoryUnitDraft } from "#stories/units/types";
import { StoryGateSchema } from "@reintersect/effect/schema";
import { Array, Duration, Effect, Either, HashMap, Option, Order, Schema } from "effect";
import { DAY_MS } from "#evals/stories/corpus/compose";
import { corpusDetectionRoom, corpusRoomKeys } from "#evals/stories/corpus/detection";
import { STORIES_WEEKS } from "#evals/stories/corpus/generator";
import { corpusSourceLabels, corpusThemeJudgeClusters } from "#evals/stories/corpus/judgeInput";
import { applyJudgedCluster, applyMatchedCluster } from "#evals/stories/themes/apply";
import {
  createReplayStories,
  dismissDesignatedStory,
  promoteReplayRoom,
  unitThemes,
} from "#evals/stories/themes/lifecycle";
import { checkReplayRun } from "#evals/stories/themes/sameRun";
import {
  EMPTY_REPLAY_STATE,
  replayJudgeStories,
  roomCandidates,
  withReplayState,
} from "#evals/stories/themes/state";
import { detectionClusters } from "#stories/themes/clusters";
import { mergeCreations } from "#stories/themes/creations";
import { roomPrivacy } from "#stories/themes/judgeInput";
import { STORY_THEME_MAX_CLUSTERS, themeJudgePrompt } from "#stories/themes/judgePrompt";
import { matchCluster } from "#stories/themes/match";
import { STORY_DETECTION_HORIZON } from "#stories/themes/room";
import { ClusterMatch } from "#stories/themes/types";
import { STORY_UNIT_WORKSPACE_ROOM } from "#stories/units/types";

export const THEME_REPLAY_HARNESS_VERSION = "2026-10-26.2";

export const THEME_REPLAY_WEEKS = Array.range(1, STORIES_WEEKS);

export const DISMISSED_THEME_ID = "t07";

const WEEK_MS = 7 * DAY_MS;

export const replayWeekEndMs = (corpus: StoriesCorpus, week: number) =>
  corpus.startMs + week * WEEK_MS;

interface ReplayContext<E, R> {
  readonly corpus: StoriesCorpus;
  readonly embeddings: UnitEmbeddings;
  readonly stage: ThemeJudgeStage<E, R>;
  readonly labels: HashMap.HashMap<string, SourceLabel>;
  readonly drafts: HashMap.HashMap<string, StoryUnitDraft>;
}

interface RoomRun {
  readonly units: ReadonlyArray<LoadedStoryUnit>;
  readonly week: number;
  readonly atMs: number;
  readonly roomKey: string;
}

interface VisibleUnitsOptions {
  readonly state: ReplayState;
  readonly units: ReadonlyArray<LoadedStoryUnit>;
  readonly atMs: number;
}

export const visibleUnits = ({ state, units, atMs }: VisibleUnitsOptions) => {
  const anchored = Array.flatMap(state.stories, ({ standing, unitKeys }) =>
    standing === "live" ? unitKeys : [],
  );
  const horizon = atMs - Duration.toMillis(STORY_DETECTION_HORIZON);

  return Array.filter(units, ({ draft }) => {
    const activity = draft.lastActivityAt.getTime();

    return activity < atMs && (activity >= horizon || Array.contains(anchored, draft.sourceKey));
  });
};

export const replayRoomOrder = (units: ReadonlyArray<LoadedStoryUnit>) => {
  const [privateRooms, workspace] = Array.partition(
    corpusRoomKeys(units),
    (roomKey) => roomKey === STORY_UNIT_WORKSPACE_ROOM,
  );

  return [...workspace, ...Array.sort(privateRooms, Order.string)];
};

interface BatchTally {
  readonly state: ReplayState;
  readonly creations: ReadonlyArray<StoryCreationCandidate>;
}

interface JudgeBatchOptions<E, R> {
  readonly context: ReplayContext<E, R>;
  readonly room: DetectionRoom;
  readonly run: RoomRun;
  readonly batch: ReadonlyArray<DetectionCluster>;
}

const judgeBatch = Effect.fn("evals.stories.themes.judgeBatch")(function* <E, R>(
  tally: BatchTally,
  { context, room, run, batch }: JudgeBatchOptions<E, R>,
) {
  const entries = corpusThemeJudgeClusters({ room, clusters: batch, labels: context.labels });

  if (!Array.isNonEmptyReadonlyArray(entries)) return tally;

  const stories = replayJudgeStories({
    state: tally.state,
    roomGate: room.gate,
    drafts: context.drafts,
    labels: context.labels,
    storyIds: Array.dedupe(Array.flatMap(entries, ({ judged }) => judged.storyIds)),
  });
  const request = {
    organizationId: context.corpus.organizationId,
    clusters: Array.map(entries, ({ judged }) => judged),
    stories,
    privacy: roomPrivacy(room.gate),
  };
  const prompt = themeJudgePrompt(request);
  const answer = yield* context.stage.judge(request, tally.state);

  const call: JudgeCallRecord = {
    week: run.week,
    roomKey: run.roomKey,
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
  const recorded: BatchTally = {
    ...tally,
    state: { ...tally.state, calls: [...tally.state.calls, call] },
  };

  return Array.reduce(
    results,
    recorded,
    (current, result): BatchTally =>
      Option.match(HashMap.get(byFirstUnit, Array.headNonEmpty(result.cluster.units).id), {
        onNone: () => current,
        onSome: (cluster) => {
          const applied = applyJudgedCluster(current.state, {
            room,
            cluster,
            result,
            week: run.week,
            judgedAt: new Date(run.atMs),
          });

          return { state: applied.state, creations: [...current.creations, ...applied.creations] };
        },
      }),
  );
});

interface RunRoomOptions<E, R> {
  readonly context: ReplayContext<E, R>;
  readonly run: RoomRun;
}

const runRoom = Effect.fn("evals.stories.themes.room")(function* <E, R>(
  state: ReplayState,
  { context, run }: RunRoomOptions<E, R>,
) {
  const roomGate = Schema.decodeUnknownOption(StoryGateSchema)(run.roomKey);
  const loaded = corpusDetectionRoom({
    corpus: context.corpus,
    units: run.units,
    roomKey: run.roomKey,
    embeddings: context.embeddings,
    candidates: roomCandidates({
      corpus: context.corpus,
      state,
      roomGate,
      embeddings: context.embeddings,
    }),
  });
  const room = withReplayState({ room: loaded, state, embeddings: context.embeddings });
  const matches = Array.map(detectionClusters(room, run.atMs), (cluster) => ({
    cluster,
    match: matchCluster({ cluster, stories: room.candidates }),
  }));
  const toJudge = Array.filterMap(matches, ({ cluster, match }) =>
    Option.liftPredicate(cluster, () => ClusterMatch.$is("Judge")(match)),
  );
  const where = { room, week: run.week, judgedAt: new Date(run.atMs) };

  const matched: BatchTally = {
    state: Array.reduce(matches, state, (current, { cluster, match }) =>
      applyMatchedCluster(current, { ...where, cluster, match }),
    ),
    creations: [],
  };
  const judged = yield* Effect.reduce(
    Array.chunksOf(toJudge, STORY_THEME_MAX_CLUSTERS),
    matched,
    (tally, batch) => judgeBatch(tally, { context, room, run, batch }),
  );
  const checked = yield* checkReplayRun(judged.state, {
    stage: context.stage,
    organizationId: context.corpus.organizationId,
    labels: context.labels,
    drafts: context.drafts,
    room,
    week: run.week,
    creations: mergeCreations(judged.creations),
  });

  const created = createReplayStories(checked.state, {
    room,
    week: run.week,
    creations: checked.creations,
  });

  return Option.isSome(room.gate)
    ? promoteReplayRoom(created, {
        corpus: context.corpus,
        room,
        week: run.week,
        embeddings: context.embeddings,
      })
    : created;
});

export const runThemeReplay = Effect.fn("evals.stories.themes.replay")(function* <E, R>({
  corpus,
  units,
  embeddings,
  stage,
}: ThemeReplayOptions<E, R>) {
  const context: ReplayContext<E, R> = {
    corpus,
    embeddings,
    stage,
    labels: corpusSourceLabels(corpus),
    drafts: HashMap.fromIterable(
      Array.map(units, ({ draft }) => [draft.sourceKey, draft] as const),
    ),
  };
  const themes = unitThemes(corpus);

  return yield* Effect.reduce(THEME_REPLAY_WEEKS, EMPTY_REPLAY_STATE, (state, week) =>
    Effect.gen(function* () {
      const atMs = replayWeekEndMs(corpus, week);
      const visible = visibleUnits({ state, units, atMs });

      const ran = yield* Effect.reduce(replayRoomOrder(visible), state, (current, roomKey) =>
        runRoom(current, { context, run: { units: visible, week, atMs, roomKey } }),
      );

      return dismissDesignatedStory(ran, { themes, week, themeId: DISMISSED_THEME_ID });
    }),
  );
});
