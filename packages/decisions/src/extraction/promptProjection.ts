import type { ConversationIndex, PreparedDecisionConversation } from "#conversation/index";
import type {
  DecisionContentSegment,
  DecisionObjectReference,
  DecisionReaction,
  DecisionResourcePart,
  DecisionResourceReference,
} from "#conversation/schemas";
import type { IndexedMessage } from "#conversation/types";
import { Array, Option, pipe } from "effect";
import { projectDecisionObjectReference } from "#conversation/referenceProjection";
import { decisionObjectReferenceKey, memberPromptName } from "#conversation/types";
import { createExtractionHandleRegistry } from "./memberHandles";
import { ExtractionMemberNotRegisteredError, ExtractionReferenceNotRegisteredError } from "./types";

type ConversationReply = IndexedMessage & { readonly kind: "reply" };

const sharesResource = (message: IndexedMessage, referenceId: string) =>
  Array.some(
    message.content,
    (segment) =>
      segment.type === "reference" &&
      segment.kind === "resource" &&
      segment.referenceId === referenceId,
  );

const promptAuthor = (part: DecisionResourcePart) =>
  part.author !== null && "probable" in part && part.probable === true
    ? `${part.author} (probably)`
    : part.author;

const projectResourceMaterial = (
  index: ConversationIndex,
  reference: DecisionResourceReference,
) => ({
  ...(reference.provider === "reintersect"
    ? {
        callId: reference.callId,
        transcriptVersion: reference.transcriptVersion,
        startedAt: reference.startedAt,
        endedAt: reference.endedAt,
        summaryContext: reference.summaryContext,
      }
    : {}),
  linkedToPost: reference.linkedToPost,
  sharedIn: pipe(
    index.messages.values(),
    Array.filter((message) => sharesResource(message, reference.referenceId)),
    Array.map((message) => message.messageId),
  ),
  coverage: reference.coverage,
  omittedKinds: reference.omittedKinds,
  unavailableReason: reference.unavailableReason,
  parts: Array.map(reference.parts, (part) => ({
    partId: part.partId,
    kind: part.kind,
    author: promptAuthor(part),
    bot: part.bot,
    createdAt: part.createdAt,
    truncated: part.truncated,
    text: part.text,
    ...("call" in part ? { call: part.call } : {}),
  })),
});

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
  const projectReactions = (reactions: readonly DecisionReaction[] = []) =>
    Array.match(reactions, {
      onEmpty: () => ({}),
      onNonEmpty: (present) => ({
        reactions: Array.map(present, (reaction) => ({
          emoji: reaction.emoji,
          count: reaction.count,
          by: Array.filterMap(reaction.memberIds, (memberId) =>
            handles.handleFor("member", memberId),
          ),
        })),
      }),
    });
  const projectReply = (message: ConversationReply) => ({
    messageId: message.messageId,
    authorMemberId: memberHandle(message.authorMemberId),
    parentMessageId: message.parentMessageId,
    createdAt: message.createdAt,
    content: projectSegments(message.content),
    ...(message.attachmentContext === undefined
      ? {}
      : { attachmentContext: message.attachmentContext }),
    ...projectReactions(message.reactions),
  });
  const customEmoji = Array.match(conversation.customEmoji ?? [], {
    onEmpty: () => ({}),
    onNonEmpty: (entries) => ({
      customEmoji: Array.map(entries, ({ name, meaning }) => ({ name, meaning })),
    }),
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
      ...(conversation.callsOmitted === true ? { callsOmitted: true } : {}),
      ...(conversation.memoryContext === undefined
        ? {}
        : { memoryContext: conversation.memoryContext }),
      ...resolution,
      members: Array.map(members.values(), (member) => ({
        memberId: memberHandle(member.memberId),
        displayName: memberPromptName(member),
      })),
      ...(conversation.memberNameMatches === undefined
        ? {}
        : {
            memberNameMatches: Array.map(conversation.memberNameMatches, ({ name, memberId }) => ({
              name,
              memberId: memberHandle(memberId),
            })),
          }),
      ...(conversation.ambiguousMemberNames === undefined
        ? {}
        : { ambiguousMemberNames: conversation.ambiguousMemberNames }),
      references: Array.map(index.references.values(), (reference) => ({
        ...projectDecisionObjectReference({
          reference,
          referenceId: referenceHandle(reference),
        }),
        ...(reference.kind === "resource" ? projectResourceMaterial(index, reference) : {}),
      })),
      post: {
        messageId: root.messageId,
        authorMemberId: memberHandle(root.authorMemberId),
        createdAt: root.createdAt,
        title: projectSegments(conversation.title),
        content: projectSegments(root.content),
        ...(root.attachmentContext === undefined
          ? {}
          : { attachmentContext: root.attachmentContext }),
        ...projectReactions(root.reactions),
      },
      replies: Array.filterMap(messages.values(), (message) =>
        isReply(message) ? Option.some(projectReply(message)) : Option.none(),
      ),
      ...customEmoji,
    },
    handles,
  };
};
