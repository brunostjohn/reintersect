import type { JSONContent } from "@tiptap/core";
import type { ChatMessageForNotification } from "#notifications/circleChat/types";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { chatMessagePath, getReplyPermalink } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { conversationTitlePlainText } from "@reintersect/tiptap/server";
import { Effect, Option } from "effect";
import {
  inline,
  NOTIFICATION_EXCERPT_MAX_LENGTH,
  notificationText,
} from "#lib/notifications/notificationText";
import { directMessagePushBody } from "#notifications/newDirectMessage";
import { NotificationKeys } from "#notifications/utils";

const CHAT_MESSAGE_TEAM_SELECT = { id: true, slug: true, name: true, emoji: true } as const;

interface LoadChatMessageOptions {
  readonly messageId: string;
  readonly actorId: string | undefined;
}

export const loadChatMessage = Effect.fn("circleChat.notifications.loadMessage")(function* ({
  messageId,
  actorId,
}: LoadChatMessageOptions) {
  const db = yield* PrismaService;

  const message = yield* db.teamMessageBoardPostComment.findFirstOrThrow({
    where: { id: messageId, authorId: actorId },
    select: {
      id: true,
      content: true,
      repliesToId: true,
      replyToMessageId: true,
      author: { select: ACTOR_IDENTITY_SELECT },
      team: { select: CHAT_MESSAGE_TEAM_SELECT },
      post: {
        select: {
          id: true,
          title: true,
          aiGeneratedTitle: true,
          team: { select: CHAT_MESSAGE_TEAM_SELECT },
        },
      },
    },
  });
  const team = yield* Option.orElse(Option.fromNullable(message.team), () =>
    Option.fromNullable(message.post?.team),
  );
  const post = yield* Effect.transposeMapOption(Option.fromNullable(message.post), (filed) =>
    conversationTitlePlainText(filed).pipe(Effect.map((title) => ({ id: filed.id, title }))),
  );

  return {
    ...message,
    content: message.content as JSONContent,
    team: { ...team, label: `${team.emoji}${team.name}` },
    post,
  };
});

export const chatMessageBody = Effect.fn("circleChat.notifications.messageBody")(function* (
  content: JSONContent,
) {
  const body = yield* notificationText([inline(content)], {
    type: "comments",
    maxLength: NOTIFICATION_EXCERPT_MAX_LENGTH,
  });

  return { plain: directMessagePushBody(body.plain, content), rich: body.rich };
});

export const chatMessageRedirectUrl = (message: ChatMessageForNotification) =>
  Option.match(message.post, {
    onNone: () =>
      new URL(
        chatMessagePath({ messageId: message.id, teamSlug: message.team.slug }),
        appUrl,
      ).toString(),
    onSome: ({ id: postId }) =>
      getReplyPermalink({
        origin: appUrl,
        parentReplyId: message.repliesToId,
        postId,
        replyId: message.id,
        teamSlug: message.team.slug,
      }),
  });

export const chatMessageKeys = (message: ChatMessageForNotification) => ({
  deleteKeys: [
    NotificationKeys.team(message.team.id),
    ...Option.toArray(Option.map(message.post, ({ id }) => NotificationKeys.post(id))),
    ...Option.toArray(
      Option.map(Option.fromNullable(message.replyToMessageId), NotificationKeys.reply),
    ),
    NotificationKeys.reply(message.id),
  ],
  readKeys: [
    NotificationKeys.chatMessage(message.id),
    ...Option.toArray(Option.map(message.post, ({ id }) => NotificationKeys.post(id))),
  ],
});
