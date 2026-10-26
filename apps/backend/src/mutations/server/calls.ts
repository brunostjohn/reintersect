import {
  BackgroundJobs,
  callLeadMinutes,
  createCallOnServer,
  deferInviteeDeliveries,
  invalidateCallPublicPages,
  invalidatePublicRecaps,
  Notifications,
  scheduleCallReminder,
} from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { canEndCall, generateShareToken, loadCallForMember } from "@reintersect/effect/calls";
import { TransactionService } from "@reintersect/effect/clientServices";
import { PublicLinksDisabledError } from "@reintersect/effect/errors";
import { NotificationKeys } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import {
  CallNotScheduledError,
  CancelCallArgsSchema,
  CreateCallArgsSchema,
  callClientMutators,
  InviteToCallArgsSchema,
  RenameCallArgsSchema,
  RescheduleCallArgsSchema,
  RsvpCallArgsSchema,
  ShareCallRecapArgsSchema,
  UnshareCallRecapArgsSchema,
} from "@reintersect/zero/mutations";
import { Array, Clock, Duration, Effect, Option } from "effect";
import { insertChatCallEntry } from "#circleChat/callEntry";
import { defineServerEffectMutator } from "#zero/effect/server";

export const callServerMutators = {
  create: defineServerEffectMutator(
    CreateCallArgsSchema,
    Effect.fn("call.create.app")(function* ({ args, ctx }) {
      yield* createCallOnServer({ args, ctx, source: "app" });
      yield* insertChatCallEntry({
        ctx,
        teamId: args.teamId,
        postId: args.postId,
        callId: args.callId,
      });
    }),
  ),
  invite: defineServerEffectMutator(
    InviteToCallArgsSchema,
    Effect.fn("call.invite.server")(function* ({ args: { callId, members, emails }, ctx }) {
      const tx = yield* TransactionService;

      yield* callClientMutators.invite.effect({ args: { callId, members, emails }, ctx });

      const call = yield* tx
        .run(builder.call.where("id", "=", callId).one())
        .pipe(Effect.andThen(Option.fromNullable));
      const newParticipants = yield* tx.run(
        builder.callParticipant.where(
          "id",
          "IN",
          Array.map(members, ({ participantId }) => participantId),
        ),
      );
      const newInvites = yield* tx.run(
        builder.callInvite.where(
          "id",
          "IN",
          Array.map(emails, ({ inviteId }) => inviteId),
        ),
      );

      yield* deferInviteeDeliveries({
        callId,
        actorId: ctx.memberId,
        happeningNow: call.status === "live" || call.scheduledFor === null,
        memberIds: Array.filterMap(newParticipants, ({ memberId }) =>
          Option.fromNullable(memberId),
        ),
        inviteIds: Array.map(newInvites, ({ id }) => id),
        idempotencyKey: `call-invite:${Array.map(newParticipants, ({ id }) => id).join(",")}`,
      });
    }),
  ),
  cancel: defineServerEffectMutator(
    CancelCallArgsSchema,
    Effect.fn("call.cancel.server")(function* ({ args: { callId }, ctx }) {
      const db = yield* PrismaService;
      const schedule = yield* BackgroundJobs;
      const analytics = yield* AnalyticsService;

      const { call, teamRole } = yield* loadCallForMember({
        callId,
        memberId: ctx.memberId,
        organizationId: ctx.orgId,
      });

      if (!canEndCall({ call, memberId: ctx.memberId, teamRole }))
        return yield* new NotAllowedException({
          message: "Only the organizer or a circle admin can cancel this call",
        });

      const cancelled = yield* db.call.updateMany({
        where: {
          id: callId,
          status: "scheduled",
          startedAt: null,
          OR: [{ teamId: { not: null } }, { scheduledFor: { not: null } }],
        },
        data: { status: "cancelled" },
      });

      if (cancelled.count === 0) return yield* new CallNotScheduledError({ callId });

      const nowMs = yield* Clock.currentTimeMillis;
      const sentInvites = yield* db.callInvite.findMany({
        where: { callId, sentAt: { not: null } },
        select: { id: true },
      });
      const session = analytics.sessionFromCtx(ctx, { circleId: call.teamId ?? undefined });

      yield* defer(
        ...Array.map(sentInvites, ({ id }) =>
          schedule("send-call-invite-email", {
            payload: { callInviteId: id, kind: "cancel" },
            idempotencyKey: `invite-email:${id}:cancel`,
          }),
        ),
        schedule("remove-notifications", {
          payload: { deleteKey: NotificationKeys.call(callId) },
          idempotencyKey: `remove-call-notifications:${callId}`,
        }),
        schedule("cancel-activity-requests", {
          payload: { requestIdentity: `call:${callId}:join` },
          idempotencyKey: `cancel-call-join:${callId}`,
          attempts: 3,
          backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
        }),
        session.capture("call_cancelled", {
          call_id: callId,
          lead_minutes: callLeadMinutes({ scheduledFor: call.scheduledFor?.getTime(), nowMs }),
        }),
        invalidateCallPublicPages(callId),
      );
    }),
  ),
  reschedule: defineServerEffectMutator(
    RescheduleCallArgsSchema,
    Effect.fn("call.reschedule.server")(function* ({
      args: { callId, scheduledFor, ...restArgs },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const schedule = yield* BackgroundJobs;
      const notify = yield* Notifications;
      const analytics = yield* AnalyticsService;

      const before = yield* tx
        .run(builder.call.where("id", "=", callId).one())
        .pipe(Effect.andThen(Option.fromNullable));

      yield* callClientMutators.reschedule.effect({
        args: { callId, scheduledFor, ...restArgs },
        ctx,
      });

      const call = yield* tx
        .run(builder.call.where("id", "=", callId).one())
        .pipe(Effect.andThen(Option.fromNullable));

      if (call.scheduleSequence === before.scheduleSequence) return;

      const previousScheduledForMs = yield* Option.fromNullable(before.scheduledFor);
      const nowMs = yield* Clock.currentTimeMillis;

      const sentInvites = yield* tx.run(
        builder.callInvite
          .where("callId", "=", callId)
          .where("sentAt", "IS NOT", null)
          .where("cancelledAt", "IS", null),
      );
      const move = {
        movedByMemberId: ctx.memberId,
        previousScheduledForMs,
        scheduleSequence: call.scheduleSequence,
      };
      const session = analytics.sessionFromCtx(ctx, { circleId: call.teamId ?? undefined });

      yield* defer(
        ...Array.map(sentInvites, ({ id }) =>
          schedule("send-call-invite-email", {
            payload: { callInviteId: id, kind: "moved", move },
            idempotencyKey: `invite-email:${id}:moved:${call.scheduleSequence}`,
          }),
        ),
        scheduleCallReminder({ callId, scheduledForMs: scheduledFor, nowMs }),
        notify("call-moved", {
          payload: { callId, ...move },
          actorId: ctx.memberId,
          idempotencyKey: `${callId}:moved:${call.scheduleSequence}`,
        }),
        session.capture("call_rescheduled", {
          call_id: callId,
          lead_minutes: callLeadMinutes({ scheduledFor, nowMs }),
          shift_minutes: Math.round(
            (scheduledFor - previousScheduledForMs) / Duration.toMillis(Duration.minutes(1)),
          ),
          duration_changed: call.durationMinutes !== before.durationMinutes,
        }),
      );
      yield* defer(invalidateCallPublicPages(callId));
    }),
  ),
  rename: defineServerEffectMutator(
    RenameCallArgsSchema,
    Effect.fn("call.rename.server")(function* ({ args: { callId, title }, ctx }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;

      yield* callClientMutators.rename.effect({ args: { callId, title }, ctx });

      const call = yield* tx
        .run(builder.call.where("id", "=", callId).one())
        .pipe(Effect.andThen(Option.fromNullable));
      const session = analytics.sessionFromCtx(ctx, { circleId: call.teamId ?? undefined });

      yield* defer(
        session.capture("call_renamed", { call_id: callId }),
        invalidateCallPublicPages(callId),
      );
    }),
  ),
  rsvp: defineServerEffectMutator(
    RsvpCallArgsSchema,
    Effect.fn("call.rsvp.server")(function* ({ args: { callId, response }, ctx }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;

      yield* callClientMutators.rsvp.effect({ args: { callId, response }, ctx });

      const call = yield* tx
        .run(builder.call.where("id", "=", callId).one())
        .pipe(Effect.andThen(Option.fromNullable));
      const session = analytics.sessionFromCtx(ctx, { circleId: call.teamId ?? undefined });

      yield* defer(
        session.capture("call_rsvp_recorded", {
          call_id: callId,
          participant_kind: "member",
          response,
          source: "app",
        }),
      );
    }),
  ),
  shareRecap: defineServerEffectMutator(
    ShareCallRecapArgsSchema,
    Effect.fn("call.shareRecap.server")(function* ({ args: { callId, token }, ctx }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;

      const organization = yield* tx
        .run(builder.organization.where("id", "=", ctx.orgId).one())
        .pipe(Effect.andThen(Option.fromNullable));

      if (!organization.publicLinksEnabled) return yield* new PublicLinksDisabledError();

      yield* callClientMutators.shareRecap.effect({ args: { callId, token }, ctx });

      const call = yield* tx
        .run(builder.call.where("id", "=", callId).one())
        .pipe(Effect.andThen(Option.fromNullable));

      if (call.recapShareToken !== token) return;

      const recapShareToken = yield* generateShareToken;
      const session = analytics.sessionFromCtx(ctx, { circleId: call.teamId ?? undefined });

      yield* tx.mutate.call.update({ id: callId, recapShareToken });
      yield* defer(session.capture("call_recap_shared", { call_id: callId }));
    }),
  ),
  unshareRecap: defineServerEffectMutator(
    UnshareCallRecapArgsSchema,
    Effect.fn("call.unshareRecap.server")(function* ({ args: { callId }, ctx }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;

      const before = yield* tx.run(builder.call.where("id", "=", callId).one());

      yield* callClientMutators.unshareRecap.effect({ args: { callId }, ctx });

      if (before === undefined || before.recapShareToken === null) return;

      const session = analytics.sessionFromCtx(ctx, { circleId: before.teamId ?? undefined });

      yield* defer(session.capture("call_recap_unshared", { call_id: callId }));
      yield* defer(invalidatePublicRecaps({ callIds: [callId] }));
    }),
  ),
};
