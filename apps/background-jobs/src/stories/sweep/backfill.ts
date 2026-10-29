import { PrismaService } from "@reintersect/database";
import { Clock, Effect, Option } from "effect";
import { StoryScheduling } from "#stories/scheduling";
import { STORY_UNIT_WORKSPACE_ROOM } from "#stories/units/types";
import { STORY_BACKFILL_MARKER_FEED } from "./types.ts";

export const sweepBackfilled = Effect.fn("stories.sweep.backfilled")(function* (
  organizationId: string,
) {
  const db = yield* PrismaService;

  const marker = yield* db.storyUnitCursor.findUnique({
    where: { organizationId_feed: { organizationId, feed: STORY_BACKFILL_MARKER_FEED } },
    select: { feed: true },
  });

  return Option.isSome(Option.fromNullable(marker));
});

export const finishBackfill = Effect.fn("stories.sweep.finishBackfill")(function* (
  organizationId: string,
) {
  const db = yield* PrismaService;
  const scheduling = yield* StoryScheduling;
  const nowMs = yield* Clock.currentTimeMillis;

  yield* scheduling.requestDetection({
    organizationId,
    roomKey: STORY_UNIT_WORKSPACE_ROOM,
    trigger: "backfill",
  });
  yield* db.storyUnitCursor.createMany({
    data: [{ organizationId, feed: STORY_BACKFILL_MARKER_FEED, cursor: { at: nowMs } }],
    skipDuplicates: true,
  });
  yield* Effect.logInfo("A workspace's first story sweep finished; detecting its rooms", {
    organizationId,
  });
});
