import { S3Service } from "@reintersect/effect/services";
import { Array, Effect, Option, Schema } from "effect";
import { callScheduledSignals } from "#activity/signals/calls";
import { formatCallTime } from "#calls/display";
import { createNotification } from "#lib/notifications/index";
import {
  CALL_NOTIFICATION_TAGS,
  loadCallNotificationContent,
} from "#notifications/callNotificationContent";
import { resolveInvitedCallRecipients } from "#notifications/callRecipients";
import { NotificationKeys } from "#notifications/utils";

export const CallScheduledNotification = createNotification({
  id: "call-scheduled",
  activity: callScheduledSignals,
  payload: Schema.Struct({
    callId: Schema.String,
    invitedMemberIds: Schema.optional(Schema.Array(Schema.String)),
  }),
  membersToNotify: ({ callId, invitedMemberIds }, { actorId }) =>
    resolveInvitedCallRecipients({
      callId,
      creator: "exclude",
      excludedMemberIds: Option.toArray(Option.fromNullable(actorId)),
    }).pipe(
      Effect.map((members) =>
        Option.match(Option.fromNullable(invitedMemberIds), {
          onNone: () => members,
          onSome: (invited) => Array.intersection(members, invited),
        }),
      ),
    ),
  create: Effect.fn("CallScheduledNotification.create")(function* ({ callId }) {
    const { getFileIfKey } = yield* S3Service;

    const content = yield* loadCallNotificationContent(callId);
    if (Option.isNone(content)) return;

    const { call, callTitle, conversationTitle, data, redirectUrl } = content.value;
    if (call.status !== "scheduled" || call.scheduledFor === null) return;

    const organiserName = call.createdBy.user.firstName?.trim() || "Someone";
    const startsAt = formatCallTime({ at: call.scheduledFor, timeZone: call.timeZone });
    const note = call.note?.trim();

    return {
      tags: CALL_NOTIFICATION_TAGS,
      deleteKeys: [NotificationKeys.call(callId)],
      readKeys: [NotificationKeys.call(callId)],
      subject: callTitle
        ? `${organiserName} scheduled “${callTitle}” for ${startsAt}`
        : `${organiserName} scheduled a meeting for ${startsAt}`,
      body: note ? `${conversationTitle}\n${note}` : conversationTitle,
      avatar: yield* getFileIfKey({ key: call.createdBy.user.image }),
      data: { ...data, workflow: "call-scheduled" },
      redirectUrl,
    };
  }),
});
