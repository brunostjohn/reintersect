import type { RedisClientService } from "@reintersect/effect/services/redis";
import { Effect, Layer } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import {
  type ActivitySummaryFlushRequest,
  type ActivitySummaryRevision,
  ActivitySummaryScheduling,
} from "./scheduling";
import { advanceActivitySummaryWindow } from "./window";

const warnUnscheduled = (reason: string, { subjectKey }: ActivitySummaryRevision) =>
  Effect.logWarning("Couldn't schedule an Activity summary", { reason, subjectKey });

export const ActivitySummarySchedulingLive = Layer.effect(
  ActivitySummaryScheduling,
  Effect.gen(function* () {
    const schedule = yield* BackgroundJobs;
    const redis = yield* Effect.context<RedisClientService>();

    const scheduling = ActivitySummaryScheduling.of({
      flush: ({ memberId, subjectKey, delayMs, idempotencyKey }: ActivitySummaryFlushRequest) =>
        schedule("generate-activity-summary", {
          payload: { memberId, subjectKey },
          idempotencyKey,
          delay: delayMs,
          attempts: 3,
          backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
        }).pipe(Effect.asVoid),
      advance: (revision: ActivitySummaryRevision) =>
        advanceActivitySummaryWindow(revision).pipe(
          Effect.provideService(ActivitySummaryScheduling, scheduling),
          Effect.provide(redis),
          Effect.catchTags({
            AddJobError: (error) => warnUnscheduled(error._tag, revision),
            GetQueueError: (error) => warnUnscheduled(error._tag, revision),
            RedisError: (error) => warnUnscheduled(error._tag, revision),
          }),
        ),
    });

    return scheduling;
  }),
);
