import type {
  LoopDigestFlushRequest,
  StatusChangeNotificationRequest,
} from "#notifications/circleChat/types";
import { Effect, Layer } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import {
  CHAT_NOTIFICATION_JOB_OPTIONS,
  CircleChatNotificationScheduling,
} from "#notifications/circleChat/scheduling";

export const CircleChatNotificationSchedulingLive = Layer.effect(
  CircleChatNotificationScheduling,
  Effect.map(BackgroundJobs, (schedule) => ({
    statusChanged: (payload: StatusChangeNotificationRequest) =>
      schedule("notify-conversation-status-change", {
        payload,
        idempotencyKey: payload.changeId,
        ...CHAT_NOTIFICATION_JOB_OPTIONS,
      }).pipe(Effect.asVoid),
    flushLoopDigest: ({ teamId, delayMs, idempotencyKey }: LoopDigestFlushRequest) =>
      schedule("flush-conversation-loop-changes", {
        payload: { teamId },
        idempotencyKey,
        delay: delayMs,
        ...CHAT_NOTIFICATION_JOB_OPTIONS,
      }).pipe(Effect.asVoid),
  })),
);
