import type { Prisma } from "@reintersect/database";
import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import { Clock, Effect, Option, Schema } from "effect";
import { meetingVoicesUnlabeledSignals } from "#activity/signals/calls";
import { UNLABELED_VOICE_RESOLUTIONS } from "#calls/refine/constants";
import { createNotification } from "#lib/notifications/index";
import {
  CALL_NOTIFICATION_TAGS,
  loadCallNotificationContent,
} from "#notifications/callNotificationContent";
import { activeUnmutedNotificationTeamMemberWhere } from "#notifications/notificationRecipientEligibility";
import { NotificationKeys } from "#notifications/utils";

const UNLABELED_VOICE_WHERE = {
  kind: "voice",
  voiceResolution: { in: [...UNLABELED_VOICE_RESOLUTIONS] },
} satisfies Prisma.CallParticipantWhereInput;

export const MeetingVoicesUnlabeledNotification = createNotification({
  id: "meeting-voices-unlabeled",
  activity: meetingVoicesUnlabeledSignals,
  payload: Schema.Struct({ callId: Schema.String }),
  membersToNotify: Effect.fn("MeetingVoicesUnlabeledNotification.membersToNotify")(function* ({
    callId,
  }: {
    readonly callId: string;
  }) {
    const db = yield* PrismaService;

    const now = new Date(yield* Clock.currentTimeMillis);
    const call = yield* db.call.findFirst({
      where: {
        id: callId,
        status: "ended",
        recapDeletedAt: null,
        createdBy: { deactivated: false },
        participants: { some: UNLABELED_VOICE_WHERE },
      },
      select: { createdById: true, teamId: true },
    });

    if (call === null) return [];

    const inCircle = yield* Effect.transposeMapOption(Option.fromNullable(call.teamId), (teamId) =>
      db.teamMember.count({
        where: {
          ...activeUnmutedNotificationTeamMemberWhere(now),
          teamId,
          memberId: call.createdById,
        },
      }),
    );
    const reaches = Option.match(inCircle, { onNone: () => true, onSome: (count) => count > 0 });

    return reaches ? [call.createdById] : [];
  }),
  filterAlertRecipients: () => Effect.succeed([]),
  create: Effect.fn("MeetingVoicesUnlabeledNotification.create")(function* ({ callId }) {
    const db = yield* PrismaService;

    const content = yield* loadCallNotificationContent(callId);

    if (Option.isNone(content)) return;

    const { call, callTitle, conversationTitle, data, redirectUrl } = content.value;
    const count = yield* db.callParticipant.count({ where: { callId, ...UNLABELED_VOICE_WHERE } });

    if (count === 0) return;

    return {
      tags: CALL_NOTIFICATION_TAGS,
      deleteKeys: [
        NotificationKeys.team(call.team.id),
        NotificationKeys.post(call.postId),
        NotificationKeys.call(callId),
      ],
      readKeys: [NotificationKeys.call(callId)],
      subject: m.calls_voices_unlabeled_subject({ count }),
      body: m.calls_voices_unlabeled_body({ title: callTitle ?? conversationTitle }),
      data: { ...data, workflow: "meeting-voices-unlabeled" },
      redirectUrl,
    };
  }),
});
