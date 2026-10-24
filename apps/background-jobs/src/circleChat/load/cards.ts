import type { ChatMessage, ConversationCard } from "@reintersect/chat-structuring/contract";
import type { Prisma } from "@reintersect/database";
import { ConversationCardSchema } from "@reintersect/chat-structuring/contract";
import { actOver, deriveWaitingOn } from "@reintersect/chat-structuring/status";
import { PrismaService } from "@reintersect/database";
import { postCounts, postCountsSelect } from "@reintersect/database/turnState";
import { Array, Effect, Option, pipe, Record, Schema, Struct } from "effect";
import { referenceKey, validReferenceKeys } from "./content.ts";
import { postInputWhere } from "./crossable.ts";

export const CARD_SELECT = {
  id: true,
  titleText: true,
  phase: true,
  circleStatusId: true,
  whereStands: true,
  openQuestions: true,
  lastMessageAt: true,
  createdAt: true,
  post: { select: { ...postCountsSelect, fromChat: true, createdAt: true } },
  members: {
    select: {
      memberId: true,
      participant: true,
      waitingOn: true,
      messageCount: true,
      lastMessageAt: true,
    },
  },
} satisfies Prisma.ConversationCardSelect;

export type CardRow = Prisma.ConversationCardGetPayload<{ select: typeof CARD_SELECT }>;

export interface LoadedCard {
  readonly card: ConversationCard;
  readonly createdAtMs: number;
}

const OpenQuestionsSchema = ConversationCardSchema.fields.openQuestions;

const LIVE_POST = { post: { mergedIntoPostId: null } } as const;

export const toConversationCard = (row: CardRow): LoadedCard => ({
  createdAtMs: row.createdAt.getTime(),
  card: {
    id: row.id,
    title: row.titleText,
    line: row.whereStands ?? "",
    status: row.circleStatusId ?? row.phase,
    explicit: !row.post.fromChat,
    participants: Array.filterMap(row.members, (member) =>
      Option.liftPredicate(
        {
          id: member.memberId,
          messageCount: member.messageCount,
          lastAt: (member.lastMessageAt ?? row.lastMessageAt).toISOString(),
        },
        () => member.participant,
      ),
    ),
    openQuestions: Option.getOrElse(
      Schema.decodeUnknownOption(OpenQuestionsSchema)(row.openQuestions),
      () => [],
    ),
    waitingOn: Array.filterMap(row.members, ({ memberId, waitingOn }) =>
      Option.liftPredicate(memberId, () => waitingOn),
    ),
    references: [],
    lastMessages: [],
    messageCount: postCounts(row.post).commentCount,
    lastActivityAt: row.lastMessageAt.toISOString(),
    createdAt: row.post.createdAt.toISOString(),
  },
});

export interface LoadLiveCardsOptions {
  readonly teamId: string;
  readonly since: Date;
  readonly labelled: ReadonlyArray<string>;
}

export const loadLiveCards = Effect.fn("circleChat.load.liveCards")(function* ({
  teamId,
  since,
  labelled,
}: LoadLiveCardsOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.conversationCard.findMany({
    where: {
      teamId,
      ...LIVE_POST,
      OR: [{ lastMessageAt: { gte: since } }, { id: { in: Array.dedupe(labelled) } }],
    },
    select: CARD_SELECT,
  });

  return Array.map(rows, toConversationCard);
});

export interface LoadCardsByIdOptions {
  readonly teamId: string;
  readonly ids: ReadonlyArray<string>;
}

export const loadCardsById = Effect.fn("circleChat.load.cardsById")(function* ({
  teamId,
  ids,
}: LoadCardsByIdOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(ids)) return Array.empty<LoadedCard>();

  const rows = yield* db.conversationCard.findMany({
    where: { teamId, id: { in: Array.dedupe(ids) }, ...LIVE_POST },
    select: CARD_SELECT,
  });

  return Array.map(rows, toConversationCard);
});

export interface LoadWaitingCardIdsOptions {
  readonly teamId: string;
  readonly memberIds: ReadonlyArray<string>;
}

export const loadWaitingCardIds = Effect.fn("circleChat.load.waitingCards")(function* ({
  teamId,
  memberIds,
}: LoadWaitingCardIdsOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(memberIds)) return Array.empty<string>();

  const rows = yield* db.conversationMember.findMany({
    where: { teamId, memberId: { in: Array.dedupe(memberIds) }, waitingOn: true },
    select: { postId: true },
  });

  return Array.dedupe(Array.map(rows, ({ postId }) => postId));
});

export const loadCardReferences = Effect.fn("circleChat.load.cardReferences")(function* (
  cardIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(cardIds)) return new Map<string, ReadonlyArray<string>>();

  const crossable = yield* postInputWhere(Array.headNonEmpty(cardIds));
  const rows = yield* db.referenceOccurrence.findMany({
    where: {
      postId: { in: Array.dedupe(cardIds) },
      OR: [{ replyId: null }, { reply: { is: crossable } }],
    },
    select: {
      postId: true,
      provider: true,
      externalRef: true,
      resource: { select: { url: true } },
    },
  });

  return pipe(
    Array.filterMap(rows, ({ postId, provider, externalRef, resource }) =>
      Option.map(Option.fromNullable(postId), (id) => ({
        id,
        key: referenceKey({ provider, identifier: externalRef, url: resource.url }),
      })),
    ),
    Array.groupBy(({ id }) => id),
    Record.map((entries) => validReferenceKeys(Array.map(entries, ({ key }) => key))),
    Record.toEntries,
    (entries) => new Map<string, ReadonlyArray<string>>(entries),
  );
});

const OPEN_QUESTIONS_MAX = 20;

export const writtenMessage = (message: ChatMessage): ChatMessage => ({
  ...Struct.omit(message, "blocks"),
  attachments: Array.map(message.attachments, (attachment) =>
    Struct.pick(attachment, "kind", "name"),
  ),
});

export const derivedAsks = (messages: ReadonlyArray<ChatMessage>) => {
  const acted = actOver(Array.map(messages, writtenMessage));
  const { waitingOn, evidence, asks, roomAsks } = deriveWaitingOn(acted);

  return {
    acted,
    waitingOn,
    evidence,
    roomAsks,
    openQuestions: Array.map(
      Array.takeRight(asks, OPEN_QUESTIONS_MAX),
      ({ messageId, askedBy, addressedTo }) => ({
        messageId,
        askedBy,
        addressedTo: Array.fromIterable(addressedTo),
      }),
    ),
  };
};

export type DerivedAsks = ReturnType<typeof derivedAsks>;

export const withDerivedAsks = (card: ConversationCard, asks: DerivedAsks): ConversationCard => ({
  ...card,
  waitingOn: asks.waitingOn,
  openQuestions: asks.openQuestions,
});
