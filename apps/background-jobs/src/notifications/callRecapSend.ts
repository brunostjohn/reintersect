import { PrismaService } from "@reintersect/database";
import { getCallRecapPermalink } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, Option, Schema } from "effect";
import { callRecapSendSignals } from "#activity/signals/calls";
import { RECAP_GUEST_INVITE_WHERE } from "#calls/recapScheduling";
import { createNotification } from "#lib/notifications/index";
import {
  CALL_NOTIFICATION_TAGS,
  loadCallNotificationContent,
} from "#notifications/callNotificationContent";
import { filterCircleNotificationAlertRecipients } from "#notifications/notificationRecipientEligibility";
import { NotificationKeys } from "#notifications/utils";

const CallRecapSendPayload = Schema.Struct({ callId: Schema.String });

type CallRecapSendPayload = typeof CallRecapSendPayload.Type;

const guestList = (name: string, others: number) => {
  if (others === 0) return name;

  return `${name} and ${others} ${others === 1 ? "other" : "others"}`;
};

export const CallRecapSendNotification = createNotification({
  id: "call-recap-send",
  activity: callRecapSendSignals,
  payload: CallRecapSendPayload,
  membersToNotify: Effect.fn("CallRecapSendNotification.membersToNotify")(function* ({
    callId,
  }: CallRecapSendPayload) {
    const db = yield* PrismaService;

    const call = yield* db.call.findUnique({
      where: { id: callId },
      select: { createdById: true, teamId: true },
    });

    if (call === null || call.teamId === null) return [];

    return yield* filterCircleNotificationAlertRecipients({
      memberIds: [call.createdById],
      teamId: call.teamId,
    });
  }),
  create: Effect.fn("CallRecapSendNotification.create")(function* ({
    callId,
  }: CallRecapSendPayload) {
    const db = yield* PrismaService;

    const content = yield* loadCallNotificationContent(callId);

    if (Option.isNone(content)) return;

    const { call, callTitle, conversationTitle, data } = content.value;

    if (call.processingStatus !== "ready" || call.summary === null) return;

    const guests = yield* db.callInvite.findMany({
      where: { ...RECAP_GUEST_INVITE_WHERE, callId, recapSentAt: null },
      orderBy: { createdAt: "asc" },
      select: {
        email: true,
        participants: { where: { kind: "guest" }, select: { guestName: true }, take: 1 },
      },
    });
    const first = Array.head(guests);

    if (Option.isNone(first)) return;

    const name = first.value.participants[0]?.guestName?.trim() || first.value.email;
    const redirectUrl = new URL(
      getCallRecapPermalink({
        origin: appUrl,
        callId,
        postId: call.postId,
        teamSlug: call.team.slug,
        source: "notification",
      }),
    );

    redirectUrl.searchParams.set("send", "guests");

    return {
      tags: CALL_NOTIFICATION_TAGS,
      deleteKeys: [
        NotificationKeys.team(call.team.id),
        NotificationKeys.post(call.postId),
        NotificationKeys.call(callId),
      ],
      readKeys: [NotificationKeys.post(call.postId)],
      subject: `Recap ready. Send it to ${guestList(name, guests.length - 1)}?`,
      body: callTitle ?? conversationTitle,
      data: { ...data, workflow: "call-recap-send" },
      redirectUrl: redirectUrl.toString(),
    };
  }),
});
