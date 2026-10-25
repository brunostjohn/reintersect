import type { MessageSource } from "@reintersect/chat-structuring/contract";
import { PrismaService } from "@reintersect/database";
import { Array, Duration, Effect, HashSet, Option } from "effect";
import { CARD_SELECT, toConversationCard } from "#circleChat/load/cards";
import { STRUCTURING_MESSAGE_SELECT, toStructuringMessage } from "#circleChat/load/messages";
import { loadPeople, referencedPeople } from "#circleChat/load/people";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";

export const CONSOLIDATE_MESSAGE_LIMIT = 200;

const DAY_MS = Duration.toMillis(Duration.days(1));

export interface LoadConsolidationDayOptions {
  readonly teamId: string;
  readonly dayStartMs: number;
  readonly sources: HashSet.HashSet<MessageSource>;
}

export const loadConsolidationDay = Effect.fn("circleChat.consolidate.load")(function* ({
  teamId,
  dayStartMs,
  sources,
}: LoadConsolidationDayOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.teamMessageBoardPostComment.findMany({
    where: {
      ...PUBLISHED_COMMENT,
      teamId,
      postId: { not: null },
      streamEntry: { isNot: null },
      createdAt: { gte: new Date(dayStartMs), lt: new Date(dayStartMs + DAY_MS) },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: CONSOLIDATE_MESSAGE_LIMIT,
    select: STRUCTURING_MESSAGE_SELECT,
  });
  const filed = Array.filter(Array.map(rows, toStructuringMessage), ({ message }) =>
    HashSet.has(sources, message.source),
  );
  const postIds = Array.dedupe(Array.filterMap(filed, ({ postId }) => Option.fromNullable(postId)));
  const cardRows = Array.isNonEmptyReadonlyArray(postIds)
    ? yield* db.conversationCard.findMany({
        where: { teamId, id: { in: postIds }, post: { mergedIntoPostId: null } },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: { ...CARD_SELECT, titleSource: true },
      })
    : [];
  const cards = Array.map(cardRows, (row) => ({
    card: toConversationCard(row).card,
    startedToday: row.post.createdAt.getTime() >= dayStartMs,
    personTitled: row.titleSource === "person",
  }));
  const cardIds = HashSet.fromIterable(Array.map(cards, ({ card }) => card.id));
  const messages = Array.filter(filed, ({ postId }) =>
    Option.exists(Option.fromNullable(postId), (id) => HashSet.has(cardIds, id)),
  );
  const people = yield* loadPeople({
    rows: messages,
    ids: referencedPeople({
      messages: Array.map(messages, ({ message }) => message),
      cards: Array.map(cards, ({ card }) => card),
    }),
  });

  return { messages, cards, people };
});
