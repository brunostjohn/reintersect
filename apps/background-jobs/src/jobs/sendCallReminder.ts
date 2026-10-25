import type { BackendAnalyticsEventProperties } from "@reintersect/effect/services";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, Resend } from "@reintersect/effect/services";
import { dev, shareUrl } from "@reintersect/effect/utils";
import { createCallReminderEmail } from "@reintersect/emails";
import { assertCircleWritableViaPrisma } from "@reintersect/zero/server";
import { Array, Effect, Option, pipe } from "effect";
import { CALL_EMAIL_SENDER, callJoinUrl } from "#calls/display";
import { callLastTimeLine } from "#calls/lastTimeLine";
import { recipientCallTime, recipientTimeZone } from "#calls/recipientTime";
import { Notifications } from "#exports/services/notifications";
import { SendCallReminderDefinition } from "#jobDefinitions/sendCallReminder";
import { emailSender, emailWorkspace, renderedEmail } from "#lib/email";
import { implementJob, withExternalServiceResilience } from "#lib/jobs/index";

interface ReminderSubjectCall {
  readonly id: string;
  readonly organizationId: string;
  readonly createdById: string;
  readonly createdBy: { readonly deactivated: boolean; readonly userId: string };
}

const reminderSubject = Effect.fn("SendCallReminderJob.subject")(function* (
  call: ReminderSubjectCall,
) {
  const db = yield* PrismaService;

  if (!call.createdBy.deactivated) {
    return Option.some({
      memberId: call.createdById,
      orgId: call.organizationId,
      userId: call.createdBy.userId,
    });
  }

  const invitee = yield* db.callParticipant.findFirst({
    where: {
      callId: call.id,
      kind: "member",
      invitedAt: { not: null },
      member: { deactivated: false },
    },
    select: { member: { select: { id: true, userId: true } } },
    orderBy: [{ invitedAt: "asc" }, { id: "asc" }],
  });

  return pipe(
    Option.fromNullable(invitee),
    Option.flatMapNullable(({ member }) => member),
    Option.map(({ id, userId }) => ({ memberId: id, orgId: call.organizationId, userId })),
  );
});

interface ReminderSentOptions {
  readonly call: ReminderSubjectCall;
  readonly scheduledForMs: number;
  readonly inviteCount: number;
  readonly lastTimeSource: BackendAnalyticsEventProperties["call_reminder_sent"]["last_time_source"];
}

const captureReminderSent = Effect.fn("SendCallReminderJob.captureSent")(function* ({
  call,
  scheduledForMs,
  inviteCount,
  lastTimeSource,
}: ReminderSentOptions) {
  const analytics = yield* AnalyticsService;

  yield* analytics
    .forSubject({
      userId: call.createdBy.userId,
      orgId: call.organizationId,
      memberId: call.createdById,
    })
    .capture("call_reminder_sent", {
      $insert_id: `call-reminder-sent-${call.id}-${scheduledForMs}`,
      call_id: call.id,
      invite_count: inviteCount,
      last_time_source: lastTimeSource,
    });
});

export const SendCallReminder = implementJob(SendCallReminderDefinition, {
  run: Effect.fn("SendCallReminderJob.run")(function* ({ callId, scheduledForMs }) {
    const db = yield* PrismaService;
    const notify = yield* Notifications;

    const call = yield* db.call.findUnique({
      where: { id: callId },
      include: {
        organization: { select: { name: true, logo: true, imageTransformedAt: true } },
        createdBy: {
          select: {
            timeZone: true,
            userId: true,
            deactivated: true,
            user: {
              select: {
                name: true,
                firstName: true,
                lastName: true,
                image: true,
                imageTransformedAt: true,
              },
            },
          },
        },
        invites: {
          where: { sentAt: { not: null }, cancelledAt: null },
          select: { id: true, email: true, rsvp: true },
        },
        participants: {
          where: { kind: "member", rsvp: "declined" },
          select: { memberId: true },
        },
      },
    });
    if (call?.status !== "scheduled" || call.scheduledFor?.getTime() !== scheduledForMs) {
      return yield* Effect.logInfo("Skipping call reminder for a call that moved on", {
        callId,
        status: call?.status ?? "missing",
      });
    }

    const { teamId, postId } = call;
    const declinedMemberIds = Array.filterMap(call.participants, ({ memberId }) =>
      Option.fromNullable(memberId),
    );

    if (teamId === null || postId === null) {
      yield* Effect.forEach(
        Array.difference(
          Array.filterMap([call.dmMemberAId, call.dmMemberBId], Option.fromNullable),
          declinedMemberIds,
        ),
        (recipientMemberId) =>
          notify("call-reminder", {
            payload: { callId, declinedMemberIds: [], recipientMemberId },
            idempotencyKey: `${callId}-${scheduledForMs}-${recipientMemberId}`,
          }),
        { discard: true },
      );

      return yield* captureReminderSent({
        call,
        scheduledForMs,
        inviteCount: 0,
        lastTimeSource: "none",
      });
    }

    const readOnly = yield* assertCircleWritableViaPrisma(teamId).pipe(
      Effect.as(false),
      Effect.catchTag("ConnectCircleReadOnlyError", () =>
        Effect.logInfo("Skipping call reminder for a call in a read-only copy", {
          callId,
          teamId,
        }).pipe(Effect.as(true)),
      ),
    );

    if (readOnly) return;

    const invites = Array.filter(call.invites, ({ rsvp }) => rsvp !== "declined");
    const subject = yield* reminderSubject(call);
    const lastTime = yield* Option.match(subject, {
      onNone: () => Effect.succeedNone,
      onSome: (member) => callLastTimeLine({ call: { ...call, teamId, postId }, subject: member }),
    });
    const lastTimeLine = Option.getOrUndefined(
      Option.map(lastTime, ({ text }) => `Last time: ${text}`),
    );

    yield* notify("call-reminder", {
      payload: { callId, declinedMemberIds, lastTimeLine },
      idempotencyKey: `${callId}-${scheduledForMs}`,
    });

    if (dev) {
      yield* Effect.logDebug("Skipping call reminder emails in local development", {
        callId,
        inviteCount: invites.length,
      });
    } else {
      const resend = yield* Resend;

      const callTitle = call.title?.trim() || undefined;
      const sender = yield* emailSender({ id: call.createdById, user: call.createdBy.user });
      const workspace = yield* emailWorkspace({ id: call.organizationId, ...call.organization });
      const { scheduledFor } = call;

      yield* Effect.forEach(
        invites,
        (invite) =>
          Effect.gen(function* () {
            const timeZone = yield* recipientTimeZone({
              organizationId: call.organizationId,
              email: invite.email,
            });
            const { html, text } = yield* renderedEmail({
              react: createCallReminderEmail({
                url: callJoinUrl(call.shareToken),
                callTitle,
                workspace,
                startsAtLabel: recipientCallTime({ at: scheduledFor, timeZone }),
                sender,
                noun: "meeting",
                assetOrigin: shareUrl,
              }),
            });

            yield* resend.emails
              .send({
                from: CALL_EMAIL_SENDER,
                to: invite.email,
                subject: `Starting in 10 minutes: ${callTitle ?? `your meeting with ${workspace.name}`}`,
                html,
                text,
              })
              .pipe(
                withExternalServiceResilience("Failed to send call reminder email", {
                  callId,
                  callInviteId: invite.id,
                }),
              );
          }),
        { concurrency: 4, discard: true },
      );
    }

    yield* captureReminderSent({
      call,
      scheduledForMs,
      inviteCount: invites.length,
      lastTimeSource: Option.match(lastTime, {
        onNone: () => "none" as const,
        onSome: ({ source }) => source,
      }),
    });
  }),
});
