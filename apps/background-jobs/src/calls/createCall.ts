import type { SessionContext } from "@reintersect/zero";
import type { CreateCallArgsSchema } from "@reintersect/zero/mutations";
import { createId } from "@paralleldrive/cuid2";
import { generateShareToken } from "@reintersect/effect/calls";
import { TransactionService } from "@reintersect/effect/clientServices";
import { AnalyticsService, type CallScheduleSource } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { callClientMutators } from "@reintersect/zero/mutations";
import { Array, Clock, Duration, Effect } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { Notifications } from "#exports/services/notifications";

export const CALL_REMINDER_LEAD = Duration.minutes(10);

export interface CallLeadMinutesOptions {
  readonly scheduledFor: number | null | undefined;
  readonly nowMs: number;
}

export const callLeadMinutes = ({ scheduledFor, nowMs }: CallLeadMinutesOptions) =>
  Math.max(
    0,
    Math.round(((scheduledFor ?? nowMs) - nowMs) / Duration.toMillis(Duration.minutes(1))),
  );

export interface ScheduleCallReminderOptions {
  readonly callId: string;
  readonly scheduledForMs: number;
  readonly nowMs: number;
}

export const scheduleCallReminder = Effect.fn("call.scheduleReminder")(function* ({
  callId,
  scheduledForMs,
  nowMs,
}: ScheduleCallReminderOptions) {
  const schedule = yield* BackgroundJobs;

  return yield* schedule("send-call-reminder", {
    payload: { callId, scheduledForMs },
    delay: Math.max(0, scheduledForMs - Duration.toMillis(CALL_REMINDER_LEAD) - nowMs),
    deduplication: { id: `reminder:${callId}:${scheduledForMs}` },
  });
});

export interface DeferInviteeDeliveriesOptions {
  readonly callId: string;
  readonly actorId: string;
  readonly happeningNow: boolean;
  readonly memberIds: ReadonlyArray<string>;
  readonly inviteIds: ReadonlyArray<string>;
  readonly idempotencyKey: string;
}

export const deferInviteeDeliveries = Effect.fn("call.deferInviteeDeliveries")(function* ({
  callId,
  actorId,
  happeningNow,
  memberIds,
  inviteIds,
  idempotencyKey,
}: DeferInviteeDeliveriesOptions) {
  const schedule = yield* BackgroundJobs;
  const notify = yield* Notifications;

  const invitedMemberIds = Array.fromIterable(memberIds);

  yield* defer(
    ...Array.map(inviteIds, (id) =>
      schedule("send-call-invite-email", {
        payload: { callInviteId: id, kind: "invite" },
        idempotencyKey: `invite-email:${id}:invite`,
      }),
    ),
  );
  yield* Effect.if(happeningNow, {
    onTrue: () =>
      notify("call-started", {
        payload: { callId, startedByMemberId: actorId, invitedMemberIds },
        actorId,
        idempotencyKey,
      }),
    onFalse: () =>
      notify("call-scheduled", {
        payload: { callId, invitedMemberIds },
        actorId,
        idempotencyKey,
      }),
  }).pipe(
    defer,
    Effect.when(() => Array.isNonEmptyArray(invitedMemberIds)),
  );
});

export interface CreateCallOnServerOptions {
  readonly args: typeof CreateCallArgsSchema.Type;
  readonly ctx: SessionContext;
  readonly source: CallScheduleSource;
}

export const createCallOnServer = Effect.fn("call.create.server")(function* ({
  args,
  ctx,
  source,
}: CreateCallOnServerOptions) {
  const tx = yield* TransactionService;
  const analytics = yield* AnalyticsService;

  const { callId, postId, teamId, mode, scheduledFor, invitees, inviteEmails } = args;

  yield* callClientMutators.create.effect({ args, ctx });

  const inserted = yield* tx.run(builder.call.where("id", "=", callId).one());

  if (inserted?.shareToken !== callId) return;

  const nowMs = yield* Clock.currentTimeMillis;
  const shareToken = yield* generateShareToken;
  const invites = Array.map(inviteEmails, (email) => ({
    id: createId(),
    callId,
    email,
    invitedById: ctx.memberId,
    createdAt: nowMs,
  }));

  yield* tx.mutate.call.update({ id: callId, shareToken });
  yield* Effect.forEach(invites, (invite) => tx.mutate.callInvite.insert(invite), {
    discard: true,
  });

  if (mode !== "scheduled" || scheduledFor === null) return;

  const session = analytics.sessionFromCtx(ctx, { circleId: teamId });

  yield* deferInviteeDeliveries({
    callId,
    actorId: ctx.memberId,
    happeningNow: false,
    memberIds: Array.map(invitees, ({ memberId }) => memberId),
    inviteIds: Array.map(invites, ({ id }) => id),
    idempotencyKey: callId,
  });
  yield* defer(
    scheduleCallReminder({ callId, scheduledForMs: scheduledFor, nowMs }),
    session.capture("call_scheduled", {
      call_id: callId,
      post_id: postId,
      invitee_member_count: invitees.length,
      invite_email_count: inviteEmails.length,
      lead_minutes: callLeadMinutes({ scheduledFor, nowMs }),
      source,
    }),
  );
});
