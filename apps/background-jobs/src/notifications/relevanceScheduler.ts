import { Effect, Layer } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { MEMORY_EXTRACTION_JOB_OPTIONS } from "#memory/scheduling";
import {
  NotificationRelevanceScheduling,
  notificationRelevanceKey,
  SCORE_NOTIFICATION_RELEVANCE_JOB,
  type ScheduleNotificationRelevanceOptions,
} from "#notifications/relevance";

export const NotificationRelevanceSchedulerLive = Layer.effect(
  NotificationRelevanceScheduling,
  Effect.gen(function* () {
    const scheduleJob = yield* BackgroundJobs;

    return {
      schedule: Effect.fn("notifications.relevance.schedule")(function* ({
        notificationIds,
        postId,
        replyIds,
      }: ScheduleNotificationRelevanceOptions) {
        yield* scheduleJob(SCORE_NOTIFICATION_RELEVANCE_JOB, {
          payload: { notificationIds, postId, replyIds },
          ...MEMORY_EXTRACTION_JOB_OPTIONS,
          idempotencyKey: notificationRelevanceKey({ notificationIds, postId, replyIds }),
          removeOnFail: true,
        });
      }),
    };
  }),
);
