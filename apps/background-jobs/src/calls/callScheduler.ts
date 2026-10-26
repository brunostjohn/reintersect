import { NotificationKeys } from "@reintersect/effect/schema";
import { Effect, Layer } from "effect";
import {
  REFINE_CALL_SPEAKERS_JOB_OPTIONS,
  refineCallSpeakersKey,
  voicesNudgeKey,
} from "#calls/refine/constants";
import {
  CallScheduling,
  PUBLIC_RECAP_REVALIDATION_JOB_OPTIONS,
  type ScheduleCallCapEndOptions,
  type ScheduleCallFinalizeOptions,
  type ScheduleCallListenOptions,
  type ScheduleCallNudgeOptions,
  type ScheduleCallSummarizeOptions,
  type ScheduleDmCallSettleOptions,
  type SchedulePublicRecapRevalidationOptions,
  type ScheduleRecapEmailOptions,
  type ScheduleRefineSpeakersOptions,
  type ScheduleVoicesNudgeOptions,
  SUMMARIZE_CALL_JOB_OPTIONS,
} from "#calls/scheduling";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { Notifications } from "#exports/services/notifications";

export const CallSchedulerLive = Layer.effect(
  CallScheduling,
  Effect.gen(function* () {
    const schedule = yield* BackgroundJobs;
    const notify = yield* Notifications;

    return CallScheduling.of({
      scheduleSummarize: Effect.fn("calls.scheduleSummarize")(function* ({
        callId,
        transcriptVersion,
        processingAttempt,
      }: ScheduleCallSummarizeOptions) {
        yield* schedule("summarize-call", {
          payload: { callId },
          idempotencyKey: `summarize:${callId}:${transcriptVersion}:${processingAttempt}`,
          ...SUMMARIZE_CALL_JOB_OPTIONS,
        });
      }),
      scheduleFinalize: Effect.fn("calls.scheduleFinalize")(function* ({
        callId,
        attempt,
        processingAttempt,
        delayMs,
      }: ScheduleCallFinalizeOptions) {
        yield* schedule("finalize-call", {
          payload: { callId, attempt },
          idempotencyKey: `finalize:${callId}:${attempt}:${processingAttempt}`,
          delay: delayMs,
        });
      }),
      scheduleCapEnd: Effect.fn("calls.scheduleCapEnd")(function* ({
        callId,
        startedAtMs,
        phase,
        delayMs,
      }: ScheduleCallCapEndOptions) {
        yield* schedule("end-call-at-cap", {
          payload: { callId, startedAtMs, phase },
          delay: delayMs,
          deduplication: { id: `cap:${callId}:${phase}`, replace: true },
        });
      }),
      scheduleListen: Effect.fn("calls.scheduleListen")(function* ({
        callId,
        dispatchedAtMs,
        delayMs,
      }: ScheduleCallListenOptions) {
        yield* schedule("listen-call", {
          payload: { callId },
          idempotencyKey: `listen:${callId}:${dispatchedAtMs}`,
          attempts: 1,
          delay: delayMs,
        });
      }),
      scheduleRemoveCallNotifications: Effect.fn("calls.scheduleRemoveCallNotifications")(
        function* (callId: string) {
          yield* schedule("remove-notifications", {
            payload: { deleteKey: NotificationKeys.call(callId) },
            idempotencyKey: `remove-call-notifications:${callId}`,
          });
          yield* schedule("cancel-activity-requests", {
            payload: { requestIdentity: `call:${callId}:join` },
            idempotencyKey: `cancel-call-join:${callId}`,
            attempts: 3,
            backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
          });
        },
      ),
      scheduleRecapEmail: Effect.fn("calls.scheduleRecapEmail")(function* ({
        callInviteId,
        sentBy,
      }: ScheduleRecapEmailOptions) {
        yield* schedule(
          "send-call-recap-email",
          sentBy === undefined
            ? { payload: { callInviteId }, idempotencyKey: `recap-email:${callInviteId}` }
            : {
                payload: { callInviteId, sentById: sentBy.memberId },
                idempotencyKey: `recap-email:${callInviteId}:${sentBy.atMs}`,
              },
        );
      }),
      schedulePublicRecapRevalidation: Effect.fn("calls.schedulePublicRecapRevalidation")(
        function* ({ callIds, delayMs }: SchedulePublicRecapRevalidationOptions) {
          yield* schedule("revalidate-public-recaps", {
            payload: { callIds },
            delay: delayMs,
            ...PUBLIC_RECAP_REVALIDATION_JOB_OPTIONS,
          });
        },
      ),
      scheduleDmCallSettle: Effect.fn("calls.scheduleDmCallSettle")(function* ({
        callId,
        trigger,
        delayMs,
      }: ScheduleDmCallSettleOptions) {
        yield* schedule("settle-dm-call", {
          payload: { callId, trigger },
          idempotencyKey: `dm-call-settle:${callId}:${trigger}`,
          delay: delayMs,
        });
      }),
      scheduleNudge: Effect.fn("calls.scheduleNudge")(function* (
        options: ScheduleCallNudgeOptions,
      ) {
        yield* notify("call-nudge", {
          payload: options,
          actorId: options.askedByMemberId ?? undefined,
          idempotencyKey: `${options.callId}:${options.memberId}`,
        });
      }),
      scheduleRefineSpeakers: Effect.fn("calls.scheduleRefineSpeakers")(function* ({
        callId,
        processingAttempt,
      }: ScheduleRefineSpeakersOptions) {
        yield* schedule("refine-call-speakers", {
          payload: { callId },
          idempotencyKey: refineCallSpeakersKey(callId, processingAttempt),
          ...REFINE_CALL_SPEAKERS_JOB_OPTIONS,
        });
      }),
      scheduleVoicesNudge: Effect.fn("calls.scheduleVoicesNudge")(function* ({
        callId,
        delayMs,
      }: ScheduleVoicesNudgeOptions) {
        yield* notify("meeting-voices-unlabeled", {
          payload: { callId },
          idempotencyKey: voicesNudgeKey(callId),
          delay: delayMs,
        });
      }),
    });
  }),
);
