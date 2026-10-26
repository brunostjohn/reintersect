import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import { dmCallCalleeOf } from "@reintersect/effect/calls";
import { S3Service } from "@reintersect/effect/services";
import { appUrl, userDisplayName } from "@reintersect/effect/utils";
import { Effect, Option, Schema } from "effect";
import { callMissedSignals } from "#activity/signals/calls";
import { createNotification } from "#lib/notifications/index";
import { notificationAvatarKey } from "#notifications/avatarKey";
import { DM_CALL_NOTIFICATION_TAGS, DM_CALLER_SELECT } from "#notifications/callRinging";
import { NotificationKeys } from "#notifications/utils";

export const CallMissedNotification = createNotification({
  id: "call-missed",
  activity: callMissedSignals,
  payload: Schema.Struct({ callId: Schema.String }),
  membersToNotify: Effect.fn("CallMissedNotification.membersToNotify")(function* ({ callId }) {
    const db = yield* PrismaService;

    const call = yield* db.call.findFirst({
      where: { id: callId, ringOutcome: "missed" },
      select: { createdById: true, dmMemberAId: true, dmMemberBId: true },
    });
    const calleeId = Option.flatMap(Option.fromNullable(call), dmCallCalleeOf);

    if (Option.isNone(calleeId)) return [];

    const active = yield* db.member.count({ where: { id: calleeId.value, deactivated: false } });

    return active > 0 ? [calleeId.value] : [];
  }),
  create: Effect.fn("CallMissedNotification.create")(function* ({ callId }) {
    const db = yield* PrismaService;
    const { getFileIfKey } = yield* S3Service;

    const call = yield* db.call.findUniqueOrThrow({
      where: { id: callId },
      select: { createdBy: DM_CALLER_SELECT },
    });
    const caller = call.createdBy;
    const tags = DM_CALL_NOTIFICATION_TAGS;

    return {
      tags,
      deleteKeys: [],
      readKeys: [NotificationKeys.conversation(caller.id)],
      subject: m.calls_dm_missed_subject({ name: userDisplayName(caller.user) }),
      body: m.calls_dm_missed_body(),
      avatar: yield* getFileIfKey({ key: yield* notificationAvatarKey(caller.user) }),
      data: {
        callId,
        workflow: "call-missed",
        tags,
        actor: {
          id: caller.id,
          firstName: caller.user.firstName,
          lastName: caller.user.lastName,
        },
      },
      redirectUrl: `${appUrl}/people/${caller.id}`,
    };
  }),
});
