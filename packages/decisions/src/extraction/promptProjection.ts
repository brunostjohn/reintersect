import type { PreparedDecisionConversation } from "#conversation/index";
import type { DecisionContentSegment, DecisionObjectReference } from "#conversation/schemas";
import type { IndexedMessage } from "#conversation/types";
import { Array, Option, pipe } from "effect";
import { projectDecisionObjectReference } from "#conversation/referenceProjection";
import { decisionObjectReferenceKey } from "#conversation/types";
import { createExtractionHandleRegistry } from "./memberHandles";
import { ExtractionMemberNotRegisteredError, ExtractionReferenceNotRegisteredError } from "./types";

type ConversationReply = IndexedMessage & { readonly kind: "reply" };

const isReply = (message: IndexedMessage): message is ConversationReply => message.kind === "reply";

export const buildExtractionConversationProjection = (prepared: PreparedDecisionConversation) => {
  const { conversation, index } = prepared;
  const { members, messages, resolutionNote, rootMessage } = index;
  const handles = createExtractionHandleRegistry(index);
  const memberHandle = (memberId: string) =>
    Option.getOrThrowWith(
      handles.handleFor("member", memberId),
      () => new ExtractionMemberNotRegisteredError({ memberId }),
    );
  const referenceHandle = (reference: Pick<DecisionObjectReference, "kind" | "referenceId">) =>
    Option.getOrThrowWith(
      handles.handleFor("reference", decisionObjectReferenceKey(reference)),
      () => new ExtractionReferenceNotRegisteredError(reference),
    );
  const projectSegments = (segments: readonly DecisionContentSegment[]) =>
    Array.map(segments, (segment) => {
      if (segment.type === "personMention") {
        return { ...segment, memberId: memberHandle(segment.memberId) };
      }
      if (segment.type === "reference") {
        return {
          ...segment,
          referenceId: referenceHandle(segment),
        };
      }

      return segment;
    });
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
      references: Array.map(index.references.values(), (reference) =>
        projectDecisionObjectReference({
          reference,
          referenceId: referenceHandle(reference),
        }),
      ),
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
