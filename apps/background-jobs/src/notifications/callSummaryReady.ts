import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, Schema } from "effect";
import { callSummaryReadySignals } from "#activity/signals/calls";
import { recapSendPromptTarget } from "#calls/recapScheduling";
import { createNotification } from "#lib/notifications/index";
import {
  CALL_NOTIFICATION_TAGS,
  loadCallNotificationContent,
} from "#notifications/callNotificationContent";
import { resolveCallConversationRecipients } from "#notifications/callRecipients";
import { scheduleNotificationRelevance } from "#notifications/relevance";
import { NotificationKeys } from "#notifications/utils";

export const CallSummaryReadyNotification = createNotification({
  id: "call-summary-ready",
  activity: callSummaryReadySignals,
  payload: Schema.Struct({
    callId: Schema.String,
  }),
  membersToNotify: Effect.fn("CallSummaryReadyNotification.membersToNotify")(function* ({
    callId,
  }: {
    readonly callId: string;
  }) {
    const askedToSend = yield* recapSendPromptTarget(callId);

    return yield* resolveCallConversationRecipients({
      actorId: undefined,
      callId,
      excludedMemberIds: Option.toArray(askedToSend),
    });
  }),
  create: Effect.fn("CallSummaryReadyNotification.create")(function* ({ callId }) {
    const content = yield* loadCallNotificationContent(callId);
    if (Option.isNone(content)) return;

    const { call, callTitle, conversationTitle, data, redirectUrl } = content.value;
    if (call.summary === null) return;

    const headline = call.summary.headline.trim() || "Summary ready";

    return {
      tags: CALL_NOTIFICATION_TAGS,
      deleteKeys: [
        NotificationKeys.team(call.team.id),
        NotificationKeys.post(call.postId),
        NotificationKeys.call(callId),
      ],
      readKeys: [NotificationKeys.post(call.postId)],
      subject: callTitle
        ? `The summary of “${callTitle}” is ready`
        : `The summary of the meeting in ${conversationTitle} is ready`,
      body: callTitle ? `${conversationTitle}\n${headline}` : headline,
      data: { ...data, workflow: "call-summary-ready" },
      redirectUrl,
    };
  }),
  afterCreate: Effect.fn("CallSummaryReadyNotification.afterCreate")(function* (rows, { callId }) {
    const db = yield* PrismaService;

    const call = yield* db.call.findUnique({ where: { id: callId }, select: { postId: true } });
    const postId = Option.flatMap(Option.fromNullable(call), ({ postId: found }) =>
      Option.fromNullable(found),
    );

    if (Option.isNone(postId)) return;

    yield* scheduleNotificationRelevance({
      notificationIds: Array.map(rows, ({ id }) => id),
      postId: postId.value,
      replyIds: [],
    });
  }),
});
