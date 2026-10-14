import { m } from "@reintersect/copy/messages";
import { Effect } from "effect";
import {
  chatMessageBody,
  chatMessageKeys,
  chatMessageRedirectUrl,
  loadChatMessage,
} from "#notifications/circleChat/message";
import { loadMentionPeople, pushActorOf } from "#notifications/personMentioned.shared";

const CHAT_MENTION_TAGS = ["circles", "chat", "mentions"];

interface ChatMentionNotificationOptions {
  readonly commentId: string;
  readonly mentionedMemberId: string;
  readonly actorId: string | undefined;
}

export const createChatMentionNotification = Effect.fn("circleChat.notifications.chatMention")(
  function* ({ commentId, mentionedMemberId, actorId }: ChatMentionNotificationOptions) {
    const message = yield* loadChatMessage({ messageId: commentId, actorId });
    const { author } = yield* loadMentionPeople({ author: message.author, mentionedMemberId });
    const body = yield* chatMessageBody(message.content);

    return {
      ...chatMessageKeys(message),
      tags: CHAT_MENTION_TAGS,
      subject: m.circle_chat_notify_mention_subject({
        name: author.firstName,
        circle: message.team.label,
      }),
      body: body.plain,
      richBody: body.rich,
      avatar: author.avatar,
      redirectUrl: chatMessageRedirectUrl(message),
      data: {
        workflow: "person-mentioned",
        circleId: message.team.id,
        messageId: commentId,
        replyId: commentId,
        tags: CHAT_MENTION_TAGS,
        actor: pushActorOf(message.author),
      },
    };
  },
);
