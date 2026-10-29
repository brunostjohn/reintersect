import type {
  DetectionCluster,
  DetectionRoom,
  JudgedThemeBatch,
  RunThemeDetectionOptions,
  StoryProposal,
  ThemeDetectionResult,
} from "./types.ts";
import { storyAudienceKind } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Array, Cause, Clock, Effect, Either, HashMap, Number, Option } from "effect";
import { mergeWindowSignals } from "#stories/assign/decide";
import { addCostUsd } from "#stories/model/cost";
import { absorbDismissedTitles, judgeThemes } from "#stories/themes/judge";
import { STORY_THEME_MAX_CLUSTERS } from "#stories/themes/judgePrompt";
import { detectionClusters } from "./clusters.ts";
import { createDetectedStory } from "./create.ts";
import { mergeCreations } from "./creations.ts";
import { loadThemeJudgeInput, roomPrivacy } from "./judgeInput.ts";
import { matchCluster } from "./match.ts";
import { promoteRoomStories } from "./promoteRoom.ts";
import { storyProposals } from "./proposals.ts";
import { loadDetectionRoom, roomAudience, roomCircleId, storyDetectionLockId } from "./room.ts";
import { checkSameRunCreations } from "./sameRun.ts";
import { ClusterMatch } from "./types.ts";
import {
  addClusterOutcomes,
  applyJudgedCluster,
  applyMatchedCluster,
  EMPTY_CLUSTER_OUTCOME,
  joinCreation,
} from "./verdicts.ts";

interface JudgeBatchOptions {
  readonly organizationId: string;
  readonly room: DetectionRoom;
  readonly clusters: ReadonlyArray<DetectionCluster>;
  readonly proposals: ReadonlyArray<StoryProposal>;
  readonly judgedAt: Date;
}

interface CaptureDetectionRanOptions {
  readonly organizationId: string;
  readonly room: DetectionRoom;
  readonly clusters: number;
  readonly judgeCalls: number;
  readonly merged: number;
  readonly result: ThemeDetectionResult;
}

const judgeBatch = Effect.fn("stories.themes.judgeBatch")(function* ({
  organizationId,
  room,
  clusters,
  proposals,
  judgedAt,
}: JudgeBatchOptions) {
  const { entries, stories, dismissed } = yield* loadThemeJudgeInput({
    organizationId,
    room,
    clusters,
    proposals,
  });

  if (!Array.isNonEmptyReadonlyArray(entries))
    return { outcome: EMPTY_CLUSTER_OUTCOME, costUsd: Option.none<number>(), calls: 0 };

  const judgement = yield* judgeThemes({
    organizationId,
    clusters: Array.map(entries, ({ judged: input }) => input),
    stories,
    privacy: roomPrivacy(room.gate),
  }).pipe(
    Effect.map(Either.right),
    Effect.catchTag("StoryTaskFailedError", (error) => Effect.succeed(Either.left(error))),
  );

  if (Either.isLeft(judgement)) {
    yield* Effect.logWarning("Couldn't judge some story clusters; they wait for the next run", {
      roomKey: room.roomKey,
      clusters: entries.length,
      reason: judgement.left.reason,
      model: judgement.left.model,
    });

    return {
      outcome: EMPTY_CLUSTER_OUTCOME,
      costUsd: Option.fromNullable(judgement.left.costUsd),
      calls: 1,
    };
  }

  const judged = judgement.right;
  const clustersByFirstUnit = HashMap.fromIterable(
    Array.map(
      entries,
      ({ cluster, judged: input }) => [Array.headNonEmpty(input.units).id, cluster] as const,
    ),
  );

  const outcomes = yield* Effect.forEach(judged.clusters, (answer) => {
    const result = absorbDismissedTitles(answer, dismissed);

    return Option.match(
      HashMap.get(clustersByFirstUnit, Array.headNonEmpty(result.cluster.units).id),
      {
        onNone: () => Effect.succeed(EMPTY_CLUSTER_OUTCOME),
        onSome: (cluster) =>
          applyJudgedCluster({ organizationId, room, cluster, result, proposals, judgedAt }),
      },
    );
  });
  yield* Effect.forEach(
    judged.mergeHints,
    (hint) => Effect.logInfo("The story theme judge suggested a merge", hint),
    { discard: true },
  );

  return {
    outcome: Array.reduce(outcomes, EMPTY_CLUSTER_OUTCOME, addClusterOutcomes),
    costUsd: Option.fromNullable(judged.costUsd),
    calls: 1,
  };
});

const captureDetectionRan = Effect.fn("stories.themes.detectionRan")(
  function* ({
    organizationId,
    room,
    clusters,
    judgeCalls,
    merged,
    result,
  }: CaptureDetectionRanOptions) {
    const analytics = yield* AnalyticsService;

    yield* analytics
      .forAgent({ orgId: organizationId, circleId: Option.getOrUndefined(roomCircleId(room.gate)) })
      .capture("story_detection_ran", {
        room_kind: storyAudienceKind(roomAudience(room.gate)),
        units: HashMap.size(room.units),
        clusters,
        created: result.createdStoryIds.length,
        joined: result.joined,
        one_off: result.oneOff,
        merged,
        judge_calls: judgeCalls,
        cost_usd: result.costUsd ?? 0,
      });
  },
  Effect.catchAllCause((cause) =>
    Effect.logWarning("Couldn't record a story detection run", { cause: Cause.pretty(cause) }),
  ),
);

export const runThemeDetection = Effect.fn("stories.themes.detect")(function* ({
  organizationId,
  roomKey,
  trigger,
  rejudge,
}: RunThemeDetectionOptions) {
  const redis = yield* RedisClientService;

  yield* Effect.annotateCurrentSpan({
    "stories.detect.room": roomKey,
    "stories.detect.trigger": trigger,
  });
  yield* redis.synchronizedMutex(storyDetectionLockId(organizationId, roomKey)).awaitLock;

  const room = yield* loadDetectionRoom({ organizationId, roomKey, rejudge });
  const nowMs = yield* Clock.currentTimeMillis;
  const clusters = detectionClusters(room, nowMs);
  const matches = Array.map(clusters, (cluster) => ({
    cluster,
    match: matchCluster({ cluster, stories: room.candidates }),
  }));
  const toJudge = Array.filterMap(matches, ({ cluster, match }) =>
    Option.liftPredicate(cluster, () => ClusterMatch.$is("Judge")(match)),
  );

  const matched = yield* Effect.forEach(matches, ({ cluster, match }) =>
    applyMatchedCluster({ organizationId, room, cluster, match }),
  );
  const judged = yield* Effect.reduce(
    Array.chunksOf(toJudge, STORY_THEME_MAX_CLUSTERS),
    Array.empty<JudgedThemeBatch>(),
    (earlier, batch) =>
      Effect.map(
        judgeBatch({
          organizationId,
          room,
          clusters: batch,
          proposals: storyProposals(
            Array.flatMap(earlier, (previous) => previous.outcome.creations),
          ),
          judgedAt: new Date(nowMs),
        }),
        (judgedBatch) => Array.append(earlier, judgedBatch),
      ),
  );

  const outcome = Array.reduce(
    Array.appendAll(
      matched,
      Array.map(judged, (batch) => batch.outcome),
    ),
    EMPTY_CLUSTER_OUTCOME,
    addClusterOutcomes,
  );
  const sameRun = yield* checkSameRunCreations({
    organizationId,
    room,
    creations: mergeCreations(outcome.creations),
  });
  const rejoined = yield* Effect.forEach(sameRun.joins, (join) =>
    joinCreation({ organizationId, room, ...join }),
  );
  const created = yield* Effect.forEach(sameRun.creations, (candidate) =>
    createDetectedStory({ organizationId, room: room.gate, ...candidate }),
  );
  const promoted = yield* Effect.if(Option.isSome(room.gate), {
    onTrue: () => promoteRoomStories({ organizationId, roomKey: room.roomKey, gate: room.gate }),
    onFalse: () => Effect.succeed(Array.empty<string>()),
  });

  const placed = Array.reduce(rejoined, outcome, addClusterOutcomes);
  const result = {
    createdStoryIds: Array.map(created, ({ storyId }) => storyId),
    joined: placed.joined,
    absorbed: outcome.absorbed,
    oneOff: outcome.oneOff,
    smallTalk: outcome.smallTalk,
    promoted: promoted.length,
    costUsd: Option.getOrNull(
      addCostUsd(
        Array.reduce(judged, Option.none<number>(), (total, batch) =>
          addCostUsd(total, batch.costUsd),
        ),
        sameRun.costUsd,
      ),
    ),
    windowSignals: mergeWindowSignals([
      ...placed.windowSignals,
      ...Array.map(created, ({ storyId, urgency }) => ({ storyId, urgency })),
      ...Array.map(promoted, (storyId) => ({ storyId, urgency: "normal" as const })),
    ]),
  } satisfies ThemeDetectionResult;

  yield* captureDetectionRan({
    organizationId,
    room,
    clusters: clusters.length,
    judgeCalls: Number.sumAll(Array.map(judged, (batch) => batch.calls)) + sameRun.calls,
    merged: sameRun.merged,
    result,
  });

  return result;
}, Effect.scoped);
