import type { ChatMessage, ConversationCard, People } from "@reintersect/chat-structuring/contract";
import type { ChatScript } from "@reintersect/chat-structuring/script";
import type { TimedReaction } from "@reintersect/chat-structuring/status";
import {
  chatMessagesAt,
  eventsUntil,
  isEventKind,
  timestampAt,
} from "@reintersect/chat-structuring/script";
import { actOver, deriveWaitingOn } from "@reintersect/chat-structuring/status";
import { Array, HashSet, Option, pipe, Record } from "effect";
import { goldAt } from "#evals/structuring/assign/labels";

const LAST_MESSAGES = 3;

export interface ConversationAtOptions {
  readonly script: ChatScript;
  readonly conversation: string;
  readonly atMs: number;
}

export const conversationMessagesAt = ({ script, conversation, atMs }: ConversationAtOptions) => {
  const gold = goldAt(script);

  return Array.filter(chatMessagesAt(script, atMs), ({ id }) => gold(id, atMs) === conversation);
};

export const nonEmptyMessages = (messages: ReadonlyArray<ChatMessage>) =>
  Array.match(messages, {
    onEmpty: () => Option.none<Array.NonEmptyReadonlyArray<ChatMessage>>(),
    onNonEmpty: (nonEmpty) => Option.some(nonEmpty),
  });

export const peopleOf = (script: ChatScript): People =>
  Record.fromEntries(Array.map(script.people, ({ id, name }) => [id, name] as const));

export interface CardForOptions {
  readonly id: string;
  readonly title: string;
  readonly messages: Array.NonEmptyReadonlyArray<ChatMessage>;
}

export const cardFor = ({ id, title, messages }: CardForOptions): ConversationCard => {
  const { waitingOn, asks } = deriveWaitingOn(actOver(messages));

  return {
    id,
    title,
    line: "",
    status: "discussing",
    explicit: false,
    participants: pipe(
      Array.groupBy(messages, ({ authorId }) => authorId),
      Record.toEntries,
      Array.map(([personId, authored]) => ({
        id: personId,
        messageCount: authored.length,
        lastAt: Array.lastNonEmpty(authored).createdAt,
      })),
    ),
    openQuestions: Array.map(asks, ({ messageId, askedBy, addressedTo }) => ({
      messageId,
      askedBy,
      addressedTo,
    })),
    waitingOn,
    references: Array.dedupe(Array.flatMap(messages, ({ references }) => references)),
    lastMessages: Array.takeRight(messages, LAST_MESSAGES),
    messageCount: messages.length,
    lastActivityAt: Array.lastNonEmpty(messages).createdAt,
  };
};

export const goldTitleOf = (script: ChatScript, conversation: string) =>
  Option.map(
    Array.findFirst(script.conversations, ({ key }) => key === conversation),
    ({ title }) => title,
  );

export interface WindowReactionsOptions {
  readonly script: ChatScript;
  readonly window: ReadonlyArray<ChatMessage>;
  readonly atMs: number;
}

export const windowReactionsAt = ({ script, window, atMs }: WindowReactionsOptions) => {
  const ids = HashSet.fromIterable(Array.map(window, ({ id }) => id));

  return Array.filterMap(
    Array.filter(eventsUntil(script, atMs), isEventKind("reaction")),
    (reaction): Option.Option<TimedReaction> =>
      HashSet.has(ids, reaction.messageId)
        ? Option.some({
            messageId: reaction.messageId,
            emoji: reaction.emoji,
            actorId: reaction.actorId,
            atMs: Date.parse(timestampAt(script, reaction.atMs)),
          })
        : Option.none(),
  );
};

export const reactionsAtMessageTime = (messages: ReadonlyArray<ChatMessage>) =>
  Array.flatMap(messages, ({ id, createdAt, reactions }) =>
    Array.flatMap(reactions, ({ emoji, actorIds }) =>
      Array.map(
        actorIds,
        (actorId): TimedReaction => ({
          messageId: id,
          emoji,
          actorId,
          atMs: Date.parse(createdAt),
        }),
      ),
    ),
  );
