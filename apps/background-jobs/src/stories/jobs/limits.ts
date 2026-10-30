import type { StoryDetectionTrigger } from "#stories/themes/types";
import { createHash } from "node:crypto";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Array, Clock, Duration, Effect, Order, Random } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { storyDetectionLockId } from "#stories/themes/room";
import {
  ASSIGN_STORY_UNITS_JOB,
  type AssignStoryUnitsPayload,
  DETECT_STORY_THEMES_JOB,
  type DetectStoryThemesPayload,
  STORY_ASSIGN_JOB_OPTIONS,
  STORY_DETECT_JOB_OPTIONS,
} from "./contract.ts";
import { StoryRoomJobTimeoutError } from "./errors.ts";

export const STORY_ASSIGN_JOB_BUDGET = Duration.minutes(10);

export const STORY_DETECT_JOB_BUDGET = Duration.minutes(30);

export const STORY_IMPORT_DETECT_JOB_BUDGET = Duration.hours(2);

export const STORY_ROOM_BUSY_DELAY = Duration.minutes(1);

const STORY_ROOM_BUSY_JITTER_MS = 30_000;

const DEFERRAL_DIGEST_LENGTH = 32;

export interface StoryRoomBudgetOptions {
  readonly job: StoryRoomJobTimeoutError["job"];
  readonly organizationId: string;
  readonly roomKey: string;
  readonly budget: Duration.Duration;
}

export const detectionBudgetOf = (trigger: StoryDetectionTrigger) =>
  trigger === "import" ? STORY_IMPORT_DETECT_JOB_BUDGET : STORY_DETECT_JOB_BUDGET;

const roomMutex = (organizationId: string, roomKey: string) =>
  Effect.map(RedisClientService, (redis) =>
    redis.synchronizedMutex(storyDetectionLockId(organizationId, roomKey)),
  );

export const holdStoryRoom = (organizationId: string, roomKey: string) =>
  Effect.flatMap(roomMutex(organizationId, roomKey), (mutex) =>
    mutex.lock.pipe(
      Effect.as(true),
      Effect.catchTag("MutexLockAlreadyHeldError", () => Effect.succeed(false)),
    ),
  );

export const awaitStoryRoom = (organizationId: string, roomKey: string) =>
  Effect.flatMap(roomMutex(organizationId, roomKey), (mutex) => mutex.awaitLock);

export const storyRoomBusy = (organizationId: string, roomKey: string) =>
  Effect.flatMap(roomMutex(organizationId, roomKey), (mutex) => mutex.isLocked);

const deferralKey = (parts: ReadonlyArray<string>, nowMs: number) =>
  Array.join(
    [
      "deferred",
      createHash("sha256")
        .update(Array.join(parts, "\u0000"))
        .digest("hex")
        .slice(0, DEFERRAL_DIGEST_LENGTH),
      String(Math.floor(nowMs / Duration.toMillis(STORY_ROOM_BUSY_DELAY))),
    ],
    "-",
  );

const busyDelayMs = Effect.map(
  Random.nextIntBetween(0, STORY_ROOM_BUSY_JITTER_MS),
  (jitter) => Duration.toMillis(STORY_ROOM_BUSY_DELAY) + jitter,
);

const budgetExceeded = ({ job, organizationId, roomKey, budget }: StoryRoomBudgetOptions) => {
  const budgetMs = Duration.toMillis(budget);

  return Effect.annotateCurrentSpan({
    "stories.job.timed_out": true,
    "stories.job.budget_ms": budgetMs,
  }).pipe(
    Effect.zipRight(
      Effect.logWarning("A story room job ran past its time budget; it will retry", {
        job,
        organizationId,
        roomKey,
        budgetMs,
      }),
    ),
    Effect.zipRight(new StoryRoomJobTimeoutError({ job, organizationId, roomKey, budgetMs })),
  );
};

export const withStoryRoomBudget =
  (options: StoryRoomBudgetOptions) =>
  <A, E, R>(run: Effect.Effect<A, E, R>) =>
    Effect.flatten(
      Effect.timeoutTo(run, {
        duration: options.budget,
        onSuccess: (value) => Effect.succeed(value),
        onTimeout: () => budgetExceeded(options),
      }),
    );

export const deferAssignment = Effect.fn("stories.jobs.deferAssignment")(function* (
  payload: typeof AssignStoryUnitsPayload.Type,
) {
  const schedule = yield* BackgroundJobs;

  const nowMs = yield* Clock.currentTimeMillis;
  const delay = yield* busyDelayMs;
  const idempotencyKey = deferralKey(
    [payload.organizationId, payload.roomKey, ...Array.sort(payload.unitKeys, Order.string)],
    nowMs,
  );

  yield* schedule(ASSIGN_STORY_UNITS_JOB, {
    payload,
    idempotencyKey,
    delay,
    ...STORY_ASSIGN_JOB_OPTIONS,
  });
  yield* Effect.annotateCurrentSpan({
    "stories.room.busy": true,
    "stories.room.deferred_ms": delay,
  });
  yield* Effect.logInfo("Another story job holds this room; the assignment runs again shortly", {
    organizationId: payload.organizationId,
    roomKey: payload.roomKey,
    delayMs: delay,
  });
});

export const deferDetection = Effect.fn("stories.jobs.deferDetection")(function* (
  payload: typeof DetectStoryThemesPayload.Type,
) {
  const schedule = yield* BackgroundJobs;

  const nowMs = yield* Clock.currentTimeMillis;
  const delay = yield* busyDelayMs;
  const idempotencyKey = deferralKey(
    [payload.organizationId ?? "", payload.roomKey ?? "", payload.trigger],
    nowMs,
  );

  yield* schedule(DETECT_STORY_THEMES_JOB, {
    payload,
    idempotencyKey,
    delay,
    ...STORY_DETECT_JOB_OPTIONS,
  });
  yield* Effect.annotateCurrentSpan({
    "stories.room.busy": true,
    "stories.room.deferred_ms": delay,
  });
  yield* Effect.logInfo("Another story job holds this room; detection runs again shortly", {
    organizationId: payload.organizationId,
    roomKey: payload.roomKey,
    delayMs: delay,
  });
});
