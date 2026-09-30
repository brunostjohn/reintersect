import { PrismaService } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { Effect, Option, Schema } from "effect";
import { formatCallTime } from "#calls/display";
import { createNotification } from "#lib/notifications/index";
import {
  CALL_NOTIFICATION_TAGS,
  loadCallNotificationContent,
} from "#notifications/callNotificationContent";
import { resolveInvitedCallRecipients } from "#notifications/callRecipients";
import { NotificationKeys } from "#notifications/utils";

export const CallMovedNotification = createNotification({
  id: "call-moved",
  payload: Schema.Struct({
    callId: Schema.String,
    movedByMemberId: Schema.String,
    previousScheduledForMs: Schema.Number,
    scheduleSequence: Schema.Number,
  }),
  membersToNotify: ({ callId }, { actorId }) =>
    resolveInvitedCallRecipients({
      callId,
      creator: "include",
      excludedMemberIds: Option.toArray(Option.fromNullable(actorId)),
    }),
  create: Effect.fn("CallMovedNotification.create")(function* ({
    callId,
    movedByMemberId,
    previousScheduledForMs,
    scheduleSequence,
  }) {
    const db = yield* PrismaService;
    const { getFileIfKey } = yield* S3Service;

    const content = yield* loadCallNotificationContent(callId);
    if (Option.isNone(content)) return;

    const { call, callTitle, conversationTitle, data, redirectUrl } = content.value;
    if (call.status !== "scheduled" || call.scheduledFor === null) return;
    if (call.scheduleSequence !== scheduleSequence) return;

    const mover = yield* db.member.findUnique({
      where: { id: movedByMemberId },
      select: { user: { select: { firstName: true, image: true } } },
    });
    const moverUser = mover?.user ?? call.createdBy.user;
    const moverName = moverUser.firstName?.trim() || "Someone";
    const startsAt = formatCallTime({ at: call.scheduledFor, timeZone: call.timeZone });
    const previously = formatCallTime({
      at: new Date(previousScheduledForMs),
      timeZone: call.timeZone,
    });

    return {
      tags: CALL_NOTIFICATION_TAGS,
      deleteKeys: [NotificationKeys.call(callId)],
      readKeys: [NotificationKeys.call(callId)],
      subject: callTitle
        ? `${moverName} moved “${callTitle}” to ${startsAt}`
        : `${moverName} moved the call to ${startsAt}`,
      body: `${conversationTitle}\nIt was ${previously}.`,
      avatar: yield* getFileIfKey({ key: moverUser.image }),
      data: { ...data, workflow: "call-moved" },
      redirectUrl,
    };
  }),
});
