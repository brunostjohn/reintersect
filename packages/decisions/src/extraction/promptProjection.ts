import type { DecisionConversation } from "#conversation/schemas";
import { Array, Option, pipe } from "effect";

type ConversationMessage = DecisionConversation["messages"][number];
type ConversationReply = ConversationMessage & { readonly kind: "reply" };

const isReply = (message: ConversationMessage): message is ConversationReply =>
  message.kind === "reply";

const projectReply = (message: ConversationReply) => ({
  messageId: message.messageId,
  authorMemberId: message.authorMemberId,
  parentMessageId: message.parentMessageId,
  createdAt: message.createdAt,
  content: message.content,
});

export const buildExtractionConversationProjection = (conversation: DecisionConversation) => {
  const root = Option.getOrThrowWith(
    Array.findFirst(conversation.messages, (message) => message.kind === "post"),
    () => new Error("Decision conversation is missing its root post"),
  );
  const closingReply = Array.findFirst(
    conversation.messages,
    (message) => message.kind === "reply" && message.messageId === conversation.anchorMessageId,
  );
  const resolutionNote = Array.findFirst(
    conversation.messages,
    (message) => message.kind === "resolution_note",
  );
  const resolution = Option.fromNullable(conversation.resolution).pipe(
    Option.map((context) => ({
      resolverMemberId: context.resolverMemberId,
      ...Option.match(closingReply, {
        onNone: () => ({}),
        onSome: (reply) => ({ reply: { messageId: reply.messageId } }),
      }),
      ...Option.match(resolutionNote, {
        onNone: () => ({}),
        onSome: (note) => ({
          note: { messageId: note.messageId, content: note.content },
        }),
      }),
    })),
    Option.match({
      onNone: () => ({}),
      onSome: (projected) => ({ resolution: projected }),
    }),
  );

  return {
    referenceTime: conversation.referenceTime,
    ...resolution,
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
    replies: pipe(conversation.messages, Array.filter(isReply), Array.map(projectReply)),
  };
};
