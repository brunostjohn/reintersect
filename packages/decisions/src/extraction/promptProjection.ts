import type { PreparedDecisionConversation } from "#conversation/index";
import type { DecisionContentSegment } from "#conversation/schemas";
import type { IndexedMessage } from "#conversation/types";
import { Array, Option, pipe } from "effect";
import { createExtractionHandleRegistry } from "./memberHandles";

type ConversationReply = IndexedMessage & { readonly kind: "reply" };

const isReply = (message: IndexedMessage): message is ConversationReply => message.kind === "reply";

export const buildExtractionConversationProjection = (prepared: PreparedDecisionConversation) => {
  const { conversation, index } = prepared;
  const { members, messages, resolutionNote, rootMessage } = index;
  const handles = createExtractionHandleRegistry(index);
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
    rootMessage,
    () => new Error("Decision conversation is missing its root post"),
  );
  const closingReply = pipe(
    Option.fromNullable(conversation.anchorMessageId),
    Option.flatMap(messages.get),
    Option.filter(isReply),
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
      members: Array.map(members.values(), (member) => ({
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
      replies: Array.filterMap(messages.values(), (message) =>
        isReply(message) ? Option.some(projectReply(message)) : Option.none(),
      ),
    },
    handles,
  };
};
