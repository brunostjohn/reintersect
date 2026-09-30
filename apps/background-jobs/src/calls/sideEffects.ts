import {
  CALL_CAP_WARNING_MS,
  CALL_MAX_DURATION_MS,
  CallSideEffects,
  type NotifyCallStartedOptions,
  type ScheduleCallCapOptions,
  type ScheduleCallFinalizeSideEffectOptions,
  type ScheduleCallListenSideEffectOptions,
} from "@reintersect/effect/calls";
import { Clock, Effect, Layer } from "effect";
import { CallScheduling } from "#calls/scheduling";
import { Notifications } from "#exports/services/notifications";

const FINALIZE_DELAY_MS = 120_000;

const logEnqueueFailure =
  (operation: string, callId: string) =>
  <A, E, R>(self: Effect.Effect<A, E, R>) =>
    self.pipe(
      Effect.asVoid,
      Effect.catchAll(() =>
        Effect.logError("A call side effect could not be enqueued", { operation, callId }),
      ),
    );

export const CallSideEffectsLive = Layer.effect(
  CallSideEffects,
  Effect.gen(function* () {
    const scheduling = yield* CallScheduling;
    const notify = yield* Notifications;

    return CallSideEffects.of({
      scheduleFinalize: ({ callId, processingAttempt }: ScheduleCallFinalizeSideEffectOptions) =>
        scheduling
          .scheduleFinalize({ callId, attempt: 0, processingAttempt, delayMs: FINALIZE_DELAY_MS })
          .pipe(logEnqueueFailure("scheduleFinalize", callId)),
      scheduleCap: ({ callId, startedAtMs }: ScheduleCallCapOptions) =>
        Clock.currentTimeMillis.pipe(
          Effect.flatMap((nowMs) =>
            scheduling.scheduleCapEnd({
              callId,
              startedAtMs,
              phase: "warn",
              delayMs: Math.max(
                0,
                startedAtMs + CALL_MAX_DURATION_MS - CALL_CAP_WARNING_MS - nowMs,
              ),
            }),
          ),
          logEnqueueFailure("scheduleCap", callId),
        ),
      scheduleListen: ({ callId }: ScheduleCallListenSideEffectOptions) =>
        Clock.currentTimeMillis.pipe(
          Effect.flatMap((dispatchedAtMs) => scheduling.scheduleListen({ callId, dispatchedAtMs })),
          logEnqueueFailure("scheduleListen", callId),
        ),
      notifyStarted: ({ callId, actorMemberId }: NotifyCallStartedOptions) =>
        notify("call-started", {
          payload: { callId, startedByMemberId: actorMemberId },
          actorId: actorMemberId,
          idempotencyKey: callId,
        }).pipe(logEnqueueFailure("notifyStarted", callId)),
      removeCallNotifications: (callId: string) =>
        scheduling
          .scheduleRemoveCallNotifications(callId)
          .pipe(logEnqueueFailure("removeCallNotifications", callId)),
      invalidatePublicPages: (callId: string) =>
        scheduling
          .schedulePublicRecapRevalidation({ callIds: [callId], delayMs: 0 })
          .pipe(logEnqueueFailure("invalidatePublicPages", callId)),
    });
  }),
);
