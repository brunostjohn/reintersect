import type { ChatMessage } from "@reintersect/chat-structuring/contract";
import type { DecisionConversation, DecisionMessage } from "@reintersect/decisions";
import { Array, Option, pipe, Record } from "effect";

const segmentText = (
  names: ReadonlyMap<string, string>,
  segment: DecisionMessage["content"][number],
) => {
  if (segment.type === "text") return segment.text;
  if (segment.type === "personMention") return `@${names.get(segment.memberId) ?? "someone"}`;

  return "";
};

export const decisionChatMessages = (conversation: DecisionConversation) => {
  const names = new Map(
    Array.map(
      conversation.members,
      ({ memberId, displayName }) => [memberId, displayName] as const,
    ),
  );
  const kinds = new Map(
    Array.map(conversation.members, ({ memberId, kind }) => [memberId, kind] as const),
  );

  return Array.map(
    conversation.messages,
    (message): ChatMessage => ({
      id: message.messageId,
      authorId: message.authorMemberId,
      authorKind: kinds.get(message.authorMemberId) === "app" ? "app" : "member",
      createdAt: message.createdAt,
      text: Array.join(
        Array.map(message.content, (segment) => segmentText(names, segment)),
        "",
      ).trim(),
      ...pipe(
        Option.fromNullable(message.parentMessageId),
        Option.match({ onNone: () => ({}), onSome: (replyToId) => ({ replyToId }) }),
      ),
      mentions: Array.filterMap(message.content, (segment) =>
        segment.type === "personMention" ? Option.some(segment.memberId) : Option.none(),
      ),
      references: [],
      attachments: [],
      reactions: Array.map(message.reactions ?? [], ({ emoji, memberIds }) => ({
        emoji,
        actorIds: memberIds,
      })),
      source: "native",
    }),
  );
};

export const decisionPeople = (conversation: DecisionConversation) =>
  Record.fromEntries(
    Array.map(
      conversation.members,
      ({ memberId, displayName }) => [memberId, displayName] as const,
    ),
  );
