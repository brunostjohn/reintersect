import { PrismaService } from "@reintersect/database";
import { Clock, Duration, Effect, Option } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { storiesJobsEnabled } from "#stories/config";
import {
  DISTILL_STORY_JOB,
  STORY_DISTILL_JOB_OPTIONS,
  STORY_DISTILL_STEER_BUCKET,
  STORY_DISTILL_STEER_DELAY,
  STORY_DISTILL_STEER_THRESHOLD,
} from "./contract.ts";

export const steerDistillKey = (storyId: string, nowMs: number) =>
  `${storyId}-steers-${Math.floor(nowMs / Duration.toMillis(STORY_DISTILL_STEER_BUCKET))}`;

export const requestSteerDistill = Effect.fn("stories.distill.requestForSteers")(function* (
  storyId: string,
) {
  const db = yield* PrismaService;
  const schedule = yield* BackgroundJobs;

  const enabled = yield* storiesJobsEnabled;

  if (!enabled) return false;

  const story = Option.fromNullable(
    yield* db.story.findUnique({ where: { id: storyId }, select: { organizationId: true } }),
  );
  const undistilled = yield* db.storySteer.count({ where: { storyId, distilledAt: null } });

  if (Option.isNone(story) || undistilled < STORY_DISTILL_STEER_THRESHOLD) return false;

  const nowMs = yield* Clock.currentTimeMillis;
  const skipped = (error: { readonly _tag: string }) =>
    Effect.as(
      Effect.logWarning("Couldn't ask for a story distill; the nightly run picks it up", {
        storyId,
        error: error._tag,
      }),
      false,
    );

  return yield* schedule(DISTILL_STORY_JOB, {
    payload: {
      organizationId: story.value.organizationId,
      storyId,
      trigger: "steers",
      requestedAt: nowMs,
    },
    idempotencyKey: steerDistillKey(storyId, nowMs),
    delay: Duration.toMillis(STORY_DISTILL_STEER_DELAY),
    ...STORY_DISTILL_JOB_OPTIONS,
  }).pipe(Effect.as(true), Effect.catchTags({ AddJobError: skipped, GetQueueError: skipped }));
});
