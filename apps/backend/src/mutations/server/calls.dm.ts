import {
  BackgroundJobs,
  callLeadMinutes,
  Notifications,
  scheduleCallReminder,
} from "@reintersect/background-jobs";
import { generateShareToken } from "@reintersect/effect/calls";
import { TransactionService } from "@reintersect/effect/clientServices";
import { DM_CALL_RING_MS } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import {
  callDmClientMutators,
  callDmScheduleClientMutators,
  DeclineDmCallArgsSchema,
  ScheduleDmArgsSchema,
  StartDmCallArgsSchema,
} from "@reintersect/zero/mutations";
import { Clock, Effect, Option } from "effect";
import { defineServerEffectMutator } from "#zero/effect/server";

export const callDmServerMutators = {
  startDm: defineServerEffectMutator(
    StartDmCallArgsSchema,
    Effect.fn("call.startDm.server")(function* ({ args, ctx }) {
      const tx = yield* TransactionService;
      const schedule = yield* BackgroundJobs;
      const notify = yield* Notifications;
      const analytics = yield* AnalyticsService;

      const result = yield* callDmClientMutators.startDm.effect({ args, ctx });

      if (!result.started) return result;

      const { callId } = result;
      const shareToken = yield* generateShareToken;

      yield* tx.mutate.call.update({ id: callId, shareToken });
      yield* defer(
        schedule("settle-dm-call", {
          payload: { callId, trigger: "timeout" },
          idempotencyKey: `dm-call-settle:${callId}:timeout`,
          delay: DM_CALL_RING_MS,
        }),
        notify("call-ringing", {
          payload: { callId },
          actorId: ctx.memberId,
          idempotencyKey: `call-ringing:${callId}`,
        }),
        analytics.sessionFromCtx(ctx).capture("dm_call_started", { call_id: callId }),
      );

      return result;
    }),
  ),
  scheduleDm: defineServerEffectMutator(
    ScheduleDmArgsSchema,
    Effect.fn("call.scheduleDm.server")(function* ({
      args: { callId, scheduledFor, ...restArgs },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;

      const result = yield* callDmScheduleClientMutators.scheduleDm.effect({
        args: { callId, scheduledFor, ...restArgs },
        ctx,
      });

      if (!result.created) return result;

      const shareToken = yield* generateShareToken;
      const nowMs = yield* Clock.currentTimeMillis;

      yield* tx.mutate.call.update({ id: callId, shareToken });
      yield* defer(
        scheduleCallReminder({ callId, scheduledForMs: scheduledFor, nowMs }),
        analytics.sessionFromCtx(ctx).capture("dm_call_scheduled", {
          call_id: callId,
          lead_minutes: callLeadMinutes({ scheduledFor, nowMs }),
        }),
      );

      return result;
    }),
  ),
  declineDm: defineServerEffectMutator(
    DeclineDmCallArgsSchema,
    Effect.fn("call.declineDm.server")(function* ({ args: { callId }, ctx }) {
      const tx = yield* TransactionService;
      const schedule = yield* BackgroundJobs;
      const analytics = yield* AnalyticsService;

      const result = yield* callDmClientMutators.declineDm.effect({ args: { callId }, ctx });

      if (!result.declined) return result;

      const nowMs = yield* Clock.currentTimeMillis;
      const call = yield* tx
        .run(builder.call.where("id", "=", callId).one())
        .pipe(Effect.andThen(Option.fromNullable));

      yield* defer(
        schedule("settle-dm-call", {
          payload: { callId, trigger: "declined" },
          idempotencyKey: `dm-call-settle:${callId}:declined`,
        }),
        analytics.sessionFromCtx(ctx).capture("dm_call_ring_outcome", {
          call_id: callId,
          outcome: "declined",
          ring_seconds: Math.max(0, Math.round((nowMs - call.createdAt) / 1000)),
        }),
      );

      return result;
    }),
  ),
};
