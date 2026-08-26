import type { DecisionConversation } from "#conversation/schemas";
import { Array, Option } from "effect";

type ConversationMessage = DecisionConversation["messages"][number];

const projectReply = (message: ConversationMessage) => ({
  messageId: message.messageId,
  authorMemberId: message.authorMemberId,
  parentMessageId: message.parentMessageId,
  createdAt: message.createdAt,
  content: message.content,
});

export const buildExtractionConversationProjection = (conversation: DecisionConversation) => {
  const root = Option.getOrThrowWith(
    Array.findFirst(conversation.messages, (message) => message.parentMessageId === null),
    () => new Error("Decision conversation is missing its root post"),
  );

  return {
    referenceTime: conversation.referenceTime,
    ...(conversation.anchorMessageId === null
      ? {}
      : { anchorMessageId: conversation.anchorMessageId }),
    ...(conversation.resolution === undefined
      ? {}
      : {
          resolution: {
            resolverMemberId: conversation.resolution.resolverMemberId,
            mode: conversation.resolution.mode,
          },
        }),
    members: Array.map(conversation.members, (member) => ({
      memberId: member.memberId,
      displayName: member.displayName,
    })),
    post: {
      messageId: root.messageId,
      authorMemberId: root.authorMemberId,
      createdAt: root.createdAt,
      title: conversation.title,
      content: root.content,
    },
    // The v1 conversation schema stores one parentless root post alongside every reply.
    // `post` already projects that root, so keep only messages with parents here.
    replies: Array.filterMap(conversation.messages, (message) =>
      message.parentMessageId === null ? Option.none() : Option.some(projectReply(message)),
    ),
  };
};
