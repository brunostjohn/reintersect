import { PrismaService } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { Effect, Option, Schema } from "effect";
import { callMovedSignals } from "#activity/signals/calls";
import { formatCallTime } from "#calls/display";
import { createNotification } from "#lib/notifications/index";
import {
  CALL_NOTIFICATION_TAGS,
  loadCallNotificationContent,
} from "#notifications/callNotificationContent";
import { resolveInvitedCallRecipients } from "#notifications/callRecipients";
import { loadPairCallContent } from "#notifications/pairCallContent";
import { NotificationKeys } from "#notifications/utils";

interface PairCallMovedOptions {
  readonly callId: string;
  readonly movedByMemberId: string;
  readonly previousScheduledForMs: number;
  readonly scheduleSequence: number;
}

const pairCallMoved = Effect.fn("CallMovedNotification.pair")(function* ({
  callId,
  movedByMemberId,
  previousScheduledForMs,
  scheduleSequence,
}: PairCallMovedOptions) {
  const content = yield* loadPairCallContent({
    callId,
    memberId: movedByMemberId,
    memberIs: "partner",
  });

  if (Option.isNone(content)) return;

  const { call, callTitle, partner, timeZone, avatar, tags, deleteKeys, readKeys, data } =
    content.value;

  if (call.status !== "scheduled" || call.scheduledFor === null) return;
  if (call.scheduleSequence !== scheduleSequence) return;

  const moverName = partner.firstName?.trim() || partner.name;
  const startsAt = formatCallTime({ at: call.scheduledFor, timeZone });
  const previously = formatCallTime({ at: new Date(previousScheduledForMs), timeZone });

  return {
    tags,
    deleteKeys,
    readKeys,
    subject: callTitle
      ? `${moverName} moved “${callTitle}” to ${startsAt}`
      : `${moverName} moved your call to ${startsAt}`,
    body: `It was ${previously}.`,
    avatar,
    data: {
      ...data,
      workflow: "call-moved",
      actor: { id: partner.id, firstName: partner.firstName, lastName: partner.lastName },
    },
    redirectUrl: content.value.redirectUrl,
  };
});

export const CallMovedNotification = createNotification({
  id: "call-moved",
  activity: callMovedSignals,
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

    if (Option.isNone(content)) {
      return yield* pairCallMoved({
        callId,
        movedByMemberId,
        previousScheduledForMs,
        scheduleSequence,
      });
    }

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
