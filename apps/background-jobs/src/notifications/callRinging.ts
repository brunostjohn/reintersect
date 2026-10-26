import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import { dmCallCalleeOf } from "@reintersect/effect/calls";
import { CALL_RINGING_NOTIFICATION_TYPE, dmCallPath } from "@reintersect/effect/schema";
import { S3Service } from "@reintersect/effect/services";
import { appUrl, userDisplayName } from "@reintersect/effect/utils";
import { Effect, Option, Schema } from "effect";
import { callRingingSignals } from "#activity/signals/calls";
import { createNotification } from "#lib/notifications/index";
import { notificationAvatarKey } from "#notifications/avatarKey";
import { NotificationKeys } from "#notifications/utils";

export const DM_CALL_NOTIFICATION_TAGS = ["messages", "calls"];

export const DM_CALLER_SELECT = {
  select: {
    id: true,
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
} as const;

export const CallRingingNotification = createNotification({
  id: CALL_RINGING_NOTIFICATION_TYPE,
  activity: callRingingSignals,
  ephemeral: true,
  payload: Schema.Struct({ callId: Schema.String }),
  membersToNotify: Effect.fn("CallRingingNotification.membersToNotify")(function* (
    { callId },
    { actorId },
  ) {
    const db = yield* PrismaService;

    if (!actorId) return [];

    const call = yield* db.call.findFirst({
      where: {
        id: callId,
        createdById: actorId,
        ringOutcome: null,
        status: { in: ["scheduled", "live"] },
      },
      select: { createdById: true, dmMemberAId: true, dmMemberBId: true },
    });
    const calleeId = Option.flatMap(Option.fromNullable(call), dmCallCalleeOf);

    if (Option.isNone(calleeId)) return [];

    const active = yield* db.member.count({ where: { id: calleeId.value, deactivated: false } });

    return active > 0 ? [calleeId.value] : [];
  }),
  create: Effect.fn("CallRingingNotification.create")(function* ({ callId }, { actorId }) {
    const db = yield* PrismaService;
    const { getFileIfKey } = yield* S3Service;

    const call = yield* db.call.findFirstOrThrow({
      where: { id: callId, createdById: actorId },
      select: { createdBy: DM_CALLER_SELECT },
    });
    const caller = call.createdBy;
    const tags = DM_CALL_NOTIFICATION_TAGS;

    return {
      ephemeralId: callId,
      tags,
      deleteKeys: [],
      readKeys: [NotificationKeys.conversation(caller.id)],
      subject: m.calls_dm_ring_push_subject({ name: userDisplayName(caller.user) }),
      body: m.calls_dm_ring_push_body(),
      avatar: yield* getFileIfKey({ key: yield* notificationAvatarKey(caller.user) }),
      data: {
        callId,
        workflow: CALL_RINGING_NOTIFICATION_TYPE,
        tags,
        actor: {
          id: caller.id,
          firstName: caller.user.firstName,
          lastName: caller.user.lastName,
        },
      },
      redirectUrl: `${appUrl}${dmCallPath({ personId: caller.id, callId })}`,
    };
  }),
});
