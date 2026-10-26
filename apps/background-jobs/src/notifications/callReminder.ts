import { Array, Effect, Option, Schema } from "effect";
import { callReminderSignals } from "#activity/signals/calls";
import { formatCallTime } from "#calls/display";
import { createNotification } from "#lib/notifications/index";
import {
  CALL_NOTIFICATION_TAGS,
  loadCallNotificationContent,
} from "#notifications/callNotificationContent";
import { resolveInvitedCallRecipients } from "#notifications/callRecipients";
import { loadPairCallContent } from "#notifications/pairCallContent";
import { NotificationKeys } from "#notifications/utils";

interface PairCallReminderOptions {
  readonly callId: string;
  readonly recipientMemberId: string | undefined;
}

const pairCallReminder = Effect.fn("CallReminderNotification.pair")(function* ({
  callId,
  recipientMemberId,
}: PairCallReminderOptions) {
  const content = yield* Effect.transposeMapOption(
    Option.fromNullable(recipientMemberId),
    (memberId) => loadPairCallContent({ callId, memberId, memberIs: "recipient" }),
  ).pipe(Effect.map(Option.flatten));

  if (Option.isNone(content)) return;

  const { call, callTitle, partner, timeZone, avatar, tags, deleteKeys, readKeys, data } =
    content.value;

  if (call.status !== "scheduled" || call.scheduledFor === null) return;

  const startsAt = formatCallTime({ at: call.scheduledFor, timeZone });

  return {
    tags,
    deleteKeys,
    readKeys,
    subject: callTitle
      ? `${callTitle} starts in 10 minutes`
      : `Your call with ${partner.name} starts in 10 minutes`,
    body: callTitle ? `With ${partner.name} · ${startsAt}` : startsAt,
    avatar,
    data: { ...data, workflow: "call-reminder" },
    redirectUrl: content.value.redirectUrl,
  };
});

export const CallReminderNotification = createNotification({
  id: "call-reminder",
  activity: callReminderSignals,
  payload: Schema.Struct({
    callId: Schema.String,
    declinedMemberIds: Schema.Array(Schema.String),
    lastTimeLine: Schema.optional(Schema.String),
    recipientMemberId: Schema.optional(Schema.String),
  }),
  membersToNotify: ({ callId, declinedMemberIds, recipientMemberId }) =>
    resolveInvitedCallRecipients({
      callId,
      creator: "include",
      excludedMemberIds: declinedMemberIds,
    }).pipe(
      Effect.map((memberIds) =>
        Option.match(Option.fromNullable(recipientMemberId), {
          onNone: () => memberIds,
          onSome: (recipientId) => Array.filter(memberIds, (memberId) => memberId === recipientId),
        }),
      ),
    ),
  create: Effect.fn("CallReminderNotification.create")(function* ({
    callId,
    lastTimeLine,
    recipientMemberId,
  }) {
    const content = yield* loadCallNotificationContent(callId);

    if (Option.isNone(content)) return yield* pairCallReminder({ callId, recipientMemberId });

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
        : `Meeting in ${conversationTitle} starts in 10 minutes`,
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
