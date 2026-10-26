import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import { Effect, Option, pipe, Schema } from "effect";
import { inlineReplySignals } from "#activity/signals/messageKinds";
import { createNotification } from "#lib/notifications/index";
import {
  chatMessageBody,
  chatMessageKeys,
  chatMessageRedirectUrl,
  loadChatMessage,
} from "#notifications/circleChat/message";
import { memberReadPastMessage } from "#notifications/circleChat/readWatermark";
import { isActiveCircleMember } from "#notifications/circleChat/recipients";
import { settleSeenChatMessageNotifications } from "#notifications/circleChat/seen";
import { withoutChatMessageViewers } from "#notifications/circleChat/viewers";
import { filterCircleNotificationAlertRecipients } from "#notifications/notificationRecipientEligibility";
import { loadMentionPeople, pushActorOf } from "#notifications/personMentioned.shared";

const CHAT_INLINE_REPLY_TAGS = ["circles", "chat", "replies"];

interface InlineReplyTargetOptions {
  readonly messageId: string;
  readonly recipientMemberId: string;
  readonly actorId: string | undefined;
}

const inlineReplyCircleId = Effect.fn("ChatInlineReplyNotification.circleId")(function* ({
  messageId,
  recipientMemberId,
  actorId,
}: InlineReplyTargetOptions) {
  const db = yield* PrismaService;

  const message = yield* db.teamMessageBoardPostComment.findFirst({
    where: {
      id: messageId,
      authorId: actorId,
      replyToMessage: { author: { memberId: recipientMemberId } },
    },
    select: { teamId: true, post: { select: { teamId: true } } },
  });

  return pipe(
    Option.fromNullable(message),
    Option.flatMap(({ teamId, post }) =>
      Option.orElse(Option.fromNullable(teamId), () => Option.fromNullable(post?.teamId)),
    ),
  );
});

export const ChatInlineReplyNotification = createNotification({
  id: "chat-inline-reply",
  activity: inlineReplySignals,
  payload: Schema.Struct({
    messageId: Schema.String,
    recipientMemberId: Schema.String,
  }),
  membersToNotify: Effect.fn("ChatInlineReplyNotification.membersToNotify")(function* (
    { messageId, recipientMemberId },
    { actorId },
  ) {
    if (recipientMemberId === actorId) return [];

    const teamId = yield* inlineReplyCircleId({ messageId, recipientMemberId, actorId });

    if (Option.isNone(teamId)) return [];

    const active = yield* isActiveCircleMember({
      teamId: teamId.value,
      memberId: recipientMemberId,
    });

    if (!active) return [];

    const readPast = yield* memberReadPastMessage({ messageId, memberId: recipientMemberId });

    return readPast ? [] : [recipientMemberId];
  }),
  filterAlertRecipients: Effect.fn("ChatInlineReplyNotification.filterAlertRecipients")(function* (
    memberIds,
    { messageId, recipientMemberId },
    { actorId },
  ) {
    const teamId = yield* inlineReplyCircleId({ messageId, recipientMemberId, actorId });
    const eligible = yield* Option.match(teamId, {
      onNone: () => Effect.succeed<string[]>([]),
      onSome: (circleId) =>
        filterCircleNotificationAlertRecipients({ memberIds, teamId: circleId }),
    });

    return yield* withoutChatMessageViewers({ memberIds: eligible, messageId });
  }),
  afterCreate: (rows, { messageId }) => settleSeenChatMessageNotifications({ rows, messageId }),
  create: Effect.fn("ChatInlineReplyNotification.create")(function* (
    { messageId, recipientMemberId },
    { actorId },
  ) {
    const message = yield* loadChatMessage({ messageId, actorId });
    const { author } = yield* loadMentionPeople({
      author: message.author,
      mentionedMemberId: recipientMemberId,
    });
    const body = yield* chatMessageBody(message.content);
    const subject = Option.match(
      Option.filter(message.post, ({ title }) => title !== ""),
      {
        onNone: () =>
          m.circle_chat_notify_inline_reply_subject({
            name: author.firstName,
            circle: message.team.label,
          }),
        onSome: ({ title }) =>
          m.circle_chat_notify_inline_reply_subject_conversation({ name: author.firstName, title }),
      },
    );

    return {
      ...chatMessageKeys(message),
      tags: CHAT_INLINE_REPLY_TAGS,
      subject,
      body: body.plain,
      richBody: body.rich,
      avatar: author.avatar,
      redirectUrl: chatMessageRedirectUrl(message),
      data: {
        workflow: "chat-inline-reply",
        circleId: message.team.id,
        messageId,
        postId: Option.getOrNull(Option.map(message.post, ({ id }) => id)),
        tags: CHAT_INLINE_REPLY_TAGS,
        actor: pushActorOf(message.author),
      },
    };
  }),
});
