import type { WindowSignal } from "#stories/assign/types";
import type { StoryDetectionTrigger } from "#stories/themes/types";
import type { ChainPrivateRoomDetectionOptions, RequestDetectionOptions } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Duration, Effect } from "effect";
import { mergeWindowSignals } from "#stories/assign/decide";
import { requestCreatedBrief } from "#stories/brief/trigger";
import { StoryScheduling } from "#stories/scheduling";
import { sweepBackfilled } from "#stories/sweep/backfill";
import { runThemeDetection } from "#stories/themes/detect";
import { promoteGatedRooms } from "#stories/themes/promoteRoom";
import { STORY_DETECTION_HORIZON } from "#stories/themes/room";
import { STORY_UNIT_WORKSPACE_ROOM } from "#stories/units/types";
import { clearRejudge, readRejudge, resetPoolGrowth } from "./pool.ts";
import { rescorePooledUnits } from "./rescore.ts";

const STORY_DETECTION_FAN_OUT_CONCURRENCY = 4;

const detectionHorizon = (nowMs: number) =>
  new Date(nowMs - Duration.toMillis(STORY_DETECTION_HORIZON));

export const fanOutStoryDetection = Effect.fn("stories.jobs.detect.fanOut")(function* (
  trigger: StoryDetectionTrigger,
) {
  const db = yield* PrismaService;
  const scheduling = yield* StoryScheduling;
  const nowMs = yield* Clock.currentTimeMillis;

  const organizations = yield* db.storyUnit.findMany({
    where: { eligible: true, lastActivityAt: { gte: detectionHorizon(nowMs) } },
    distinct: ["organizationId"],
    orderBy: { organizationId: "asc" },
    select: { organizationId: true },
  });

  yield* Effect.forEach(
    organizations,
    ({ organizationId }) =>
      scheduling.requestDetection({
        organizationId,
        roomKey: STORY_UNIT_WORKSPACE_ROOM,
        trigger,
      }),
    { concurrency: STORY_DETECTION_FAN_OUT_CONCURRENCY, discard: true },
  );
  yield* Effect.annotateCurrentSpan({ "stories.detect.organizations": organizations.length });
});

export const chainPrivateRoomDetection = Effect.fn("stories.jobs.detect.chain")(function* ({
  organizationId,
  trigger,
}: ChainPrivateRoomDetectionOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* StoryScheduling;
  const nowMs = yield* Clock.currentTimeMillis;

  const rooms = yield* db.storyUnit.findMany({
    where: {
      organizationId,
      eligible: true,
      roomKey: { not: STORY_UNIT_WORKSPACE_ROOM },
      lastActivityAt: { gte: detectionHorizon(nowMs) },
    },
    distinct: ["roomKey"],
    orderBy: { roomKey: "asc" },
    select: { roomKey: true },
  });

  yield* Effect.forEach(
    rooms,
    ({ roomKey }) => scheduling.requestDetection({ organizationId, roomKey, trigger }),
    { discard: true },
  );

  return rooms.length;
});

export const detectStoryRoom = Effect.fn("stories.jobs.detect.room")(function* ({
  organizationId,
  roomKey,
  trigger,
}: RequestDetectionOptions) {
  const scheduling = yield* StoryScheduling;

  const waiting = yield* Effect.if(trigger === "pool" || trigger === "import", {
    onTrue: () => Effect.map(sweepBackfilled(organizationId), (backfilled) => !backfilled),
    onFalse: () => Effect.succeed(false),
  });

  if (waiting) {
    return yield* Effect.logInfo(
      "The workspace's first story sweep is still running; its finish detects every room",
      { organizationId, roomKey },
    );
  }

  const rejudge = yield* readRejudge({ organizationId, roomKey });

  yield* resetPoolGrowth({ organizationId, roomKey });

  const result = yield* runThemeDetection({ organizationId, roomKey, trigger, rejudge });
  const created = Array.isNonEmptyReadonlyArray(result.createdStoryIds);

  yield* Effect.forEach(result.windowSignals, (signal) => scheduling.markStoryDirty(signal), {
    discard: true,
  });
  yield* clearRejudge({ organizationId, roomKey, unitKeys: rejudge });

  const touchedStoryIds = Array.dedupe([
    ...result.createdStoryIds,
    ...Array.map(result.windowSignals, ({ storyId }) => storyId),
  ]);
  const rescored = yield* Effect.if(Array.isNonEmptyReadonlyArray(touchedStoryIds), {
    onTrue: () => rescorePooledUnits({ organizationId, roomKey, storyIds: touchedStoryIds }),
    onFalse: () => Effect.succeed(Array.empty<WindowSignal>()),
  });
  const promoted = yield* Effect.if(created && roomKey === STORY_UNIT_WORKSPACE_ROOM, {
    onTrue: () => promoteGatedRooms(organizationId),
    onFalse: () => Effect.succeed(Array.empty<string>()),
  });

  yield* Effect.forEach(
    mergeWindowSignals([
      ...rescored,
      ...Array.map(promoted, (storyId): WindowSignal => ({ storyId, urgency: "normal" })),
    ]),
    (signal) => scheduling.markStoryDirty(signal),
    { discard: true },
  );
  yield* requestCreatedBrief({ organizationId, createdStoryIds: result.createdStoryIds });

  const chained = yield* Effect.if(trigger !== "pool" && roomKey === STORY_UNIT_WORKSPACE_ROOM, {
    onTrue: () => chainPrivateRoomDetection({ organizationId, trigger }),
    onFalse: () => Effect.succeed(0),
  });

  yield* Effect.annotateCurrentSpan({
    "stories.detect.room": roomKey,
    "stories.detect.trigger": trigger,
    "stories.detect.rejudge_consumed": rejudge.length,
    "stories.detect.created": result.createdStoryIds.length,
    "stories.detect.rescored_signals": rescored.length,
    "stories.detect.repromoted": promoted.length,
    "stories.detect.window_signals": result.windowSignals.length,
    "stories.detect.chained_rooms": chained,
  });
});
