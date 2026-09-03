import type { DecisionContentSegment, DecisionConversation } from "#conversation/schemas";
import { Array, Option, pipe } from "effect";
import { createExtractionHandleRegistry } from "./memberHandles";

type ConversationMessage = DecisionConversation["messages"][number];
type ConversationReply = ConversationMessage & { readonly kind: "reply" };

const isReply = (message: ConversationMessage): message is ConversationReply =>
  message.kind === "reply";

export const buildExtractionConversationProjection = (conversation: DecisionConversation) => {
  const handles = createExtractionHandleRegistry(conversation);
  const memberHandle = (memberId: string) =>
    Option.getOrThrowWith(
      handles.handleFor("member", memberId),
      () => new Error(`Decision conversation member "${memberId}" is missing from the directory`),
    );
  const projectSegments = (segments: readonly DecisionContentSegment[]) =>
    Array.map(segments, (segment) =>
      segment.type === "personMention"
        ? { ...segment, memberId: memberHandle(segment.memberId) }
        : segment,
    );
  const projectReply = (message: ConversationReply) => ({
    messageId: message.messageId,
    authorMemberId: memberHandle(message.authorMemberId),
    parentMessageId: message.parentMessageId,
    createdAt: message.createdAt,
    content: projectSegments(message.content),
  });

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
      resolverMemberId: memberHandle(context.resolverMemberId),
      ...Option.match(closingReply, {
        onNone: () => ({}),
        onSome: (reply) => ({ reply: { messageId: reply.messageId } }),
      }),
      ...Option.match(resolutionNote, {
        onNone: () => ({}),
        onSome: (note) => ({
          note: { messageId: note.messageId, content: projectSegments(note.content) },
        }),
      }),
    })),
    Option.match({
      onNone: () => ({}),
      onSome: (projected) => ({ resolution: projected }),
    }),
  );

  return {
    modelInput: {
      referenceTime: conversation.referenceTime,
      ...resolution,
      members: Array.map(conversation.members, (member) => ({
        memberId: memberHandle(member.memberId),
        displayName: member.displayName,
      })),
      post: {
        messageId: root.messageId,
        authorMemberId: memberHandle(root.authorMemberId),
        createdAt: root.createdAt,
        title: projectSegments(conversation.title),
        content: projectSegments(root.content),
      },
      replies: pipe(conversation.messages, Array.filter(isReply), Array.map(projectReply)),
    },
    handles,
  };
};
