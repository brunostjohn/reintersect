import type { Prisma } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { loadMemberSubject } from "@reintersect/effect/calls";
import { AnalyticsService } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { CallScheduling } from "#calls/scheduling";
import { Notifications } from "#exports/services/notifications";

export const RECAP_GUEST_INVITE_WHERE = {
  cancelledAt: null,
  email: { not: "" },
  participants: { some: { kind: "guest", firstJoinedAt: { not: null } } },
} satisfies Prisma.CallInviteWhereInput;

export const recapSendPromptTarget = Effect.fn("calls.recapSendPromptTarget")(function* (
  callId: string,
) {
  const db = yield* PrismaService;

  const call = yield* db.call.findFirst({
    where: {
      id: callId,
      processingStatus: "ready",
      organization: { callRecapEmailsToGuests: false },
      invites: { some: { ...RECAP_GUEST_INVITE_WHERE, recapSentAt: null } },
    },
    select: { createdById: true },
  });

  return Option.map(Option.fromNullable(call), ({ createdById }) => createdById);
});

export const scheduleRecapEmails = Effect.fn("calls.scheduleRecapEmails")(function* (
  callId: string,
) {
  const db = yield* PrismaService;
  const scheduling = yield* CallScheduling;
  const analytics = yield* AnalyticsService;
  const notify = yield* Notifications;

  const call = yield* db.call.findUniqueOrThrow({
    where: { id: callId },
    select: {
      teamId: true,
      createdById: true,
      processingStatus: true,
      organization: { select: { callRecapEmailsToGuests: true } },
      invites: { where: { ...RECAP_GUEST_INVITE_WHERE, recapSentAt: null }, select: { id: true } },
    },
  });

  if (call.processingStatus !== "ready" || call.invites.length === 0) return 0;

  if (!call.organization.callRecapEmailsToGuests) {
    yield* notify("call-recap-send", { payload: { callId }, idempotencyKey: callId });

    return 0;
  }

  yield* Effect.forEach(
    call.invites,
    ({ id }) => scheduling.scheduleRecapEmail({ callInviteId: id }),
    { discard: true },
  );

  const subject = yield* loadMemberSubject({ memberId: call.createdById, circleId: call.teamId });

  yield* Option.match(subject, {
    onNone: () => Effect.void,
    onSome: (resolved) =>
      analytics.forSubject(resolved).capture("call_recap_sent_to_guests", {
        call_id: callId,
        guest_count: call.invites.length,
        source: "auto",
      }),
  });

  return call.invites.length;
});
