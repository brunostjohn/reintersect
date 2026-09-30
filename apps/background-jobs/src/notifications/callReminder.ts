import { Array, Effect, Option, Schema } from "effect";
import { formatCallTime } from "#calls/display";
import { createNotification } from "#lib/notifications/index";
import {
  CALL_NOTIFICATION_TAGS,
  loadCallNotificationContent,
} from "#notifications/callNotificationContent";
import { resolveInvitedCallRecipients } from "#notifications/callRecipients";
import { NotificationKeys } from "#notifications/utils";

export const CallReminderNotification = createNotification({
  id: "call-reminder",
  payload: Schema.Struct({
    callId: Schema.String,
    declinedMemberIds: Schema.Array(Schema.String),
    lastTimeLine: Schema.optional(Schema.String),
  }),
  membersToNotify: ({ callId, declinedMemberIds }) =>
    resolveInvitedCallRecipients({
      callId,
      creator: "include",
      excludedMemberIds: declinedMemberIds,
    }),
  create: Effect.fn("CallReminderNotification.create")(function* ({ callId, lastTimeLine }) {
    const content = yield* loadCallNotificationContent(callId);
    if (Option.isNone(content)) return;

    const { call, callTitle, conversationTitle, data, redirectUrl } = content.value;
    if (call.status !== "scheduled" || call.scheduledFor === null) return;

    const startsAt = formatCallTime({ at: call.scheduledFor, timeZone: call.timeZone });
    const schedule = `${call.team.emoji}${call.team.name} · ${startsAt}`;

    return {
      tags: CALL_NOTIFICATION_TAGS,
      deleteKeys: [NotificationKeys.call(callId)],
      readKeys: [NotificationKeys.call(callId)],
      subject: callTitle
        ? `${callTitle} starts in 10 minutes`
        : `Call in ${conversationTitle} starts in 10 minutes`,
      body: Array.join(
        Array.getSomes([
          Option.map(Option.fromNullable(callTitle), () => conversationTitle),
          Option.some(schedule),
          Option.fromNullable(lastTimeLine),
        ]),
        "\n",
      ),
      data: { ...data, workflow: "call-reminder" },
      redirectUrl,
    };
  }),
});
