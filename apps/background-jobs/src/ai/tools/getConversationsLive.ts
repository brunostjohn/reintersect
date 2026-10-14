import type { Tool } from "@effect/ai";
import type { EffectToolFn } from "@reintersect/effect/ai";
import type { JSONContent } from "@tiptap/core";
import type { GetConversations } from "#ai/tools/getConversations";
import { ACTOR_IDENTITY_SELECT, type Prisma, PrismaService } from "@reintersect/database";
import { getConversationPermalink } from "@reintersect/effect/schema";
import { CurrentUser } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { conversationTitlePlainText } from "@reintersect/tiptap/server";
import { Array, DateTime, Effect, Option, Order, pipe, Schema } from "effect";
import { readableCircleWhere } from "#ai/tools/audience";
import {
  CARD_SUMMARY_SELECT,
  type CardSummaryRow,
  cardTitle,
  compactCard,
} from "#ai/tools/conversationCard";
import { conversationListWhere, hasCardFilters } from "#ai/tools/conversationListWhere";
import { formatConversationAuthor, withSafeToolFailure } from "#ai/tools/lib";

const PAGE_SIZE = 20;

export class InvalidGetConversationsCursorError extends Schema.TaggedError<InvalidGetConversationsCursorError>()(
  "InvalidGetConversationsCursorError",
  {
    cursor: Schema.String,
    message: Schema.String,
  },
) {}

const POST_LIST_SELECT = {
  id: true,
  title: true,
  aiGeneratedTitle: true,
  aiGeneratedSummary: true,
  fromChat: true,
  createdAt: true,
  author: { select: ACTOR_IDENTITY_SELECT },
  team: { select: { emoji: true, id: true, name: true, slug: true } },
} satisfies Prisma.TeamMessageBoardPostSelect;

type ListedPost = Prisma.TeamMessageBoardPostGetPayload<{ select: typeof POST_LIST_SELECT }>;

interface Listed {
  readonly at: Date;
  readonly card: Option.Option<CardSummaryRow>;
  readonly post: ListedPost;
}

const newestFirst = Order.reverse(
  Order.combine(
    Order.mapInput(Order.Date, ({ at }: Listed) => at),
    Order.mapInput(Order.string, ({ post }: Listed) => post.id),
  ),
);

const listedConversation = ({ at, card, post }: Listed) =>
  Option.match(Option.flatMap(card, cardTitle), {
    onSome: Effect.succeed,
    onNone: () =>
      conversationTitlePlainText({
        title: post.title as JSONContent,
        aiGeneratedTitle: post.aiGeneratedTitle,
      }),
  }).pipe(
    Effect.map((title) => ({
      id: post.id,
      title,
      summary: post.aiGeneratedSummary,
      authorName: formatConversationAuthor(post.author),
      circle: post.team,
      createdAt: post.createdAt,
      lastMessageAt: at,
      fromChat: post.fromChat,
      card: Option.getOrNull(Option.map(card, compactCard)),
      url: getConversationPermalink({ origin: appUrl, postId: post.id, teamSlug: post.team.slug }),
    })),
  );

export const GetConversationsLive = Effect.fn("ai.GetConversationsLive")(function* ({
  circleIds,
  cursor,
  limit,
  ...filters
}: Tool.Parameters<typeof GetConversations>): EffectToolFn<typeof GetConversations> {
  const currentUser = yield* CurrentUser;
  const db = yield* PrismaService;
  const now = yield* DateTime.now;

  const circleWhere = yield* readableCircleWhere(currentUser);
  const pageSize = limit ?? PAGE_SIZE;
  const selectedCircleIds = circleIds?.length ? Array.fromIterable(circleIds) : undefined;
  const postWhere = {
    team: {
      ...circleWhere,
      ...(selectedCircleIds && { id: { in: selectedCircleIds } }),
    },
    mergedIntoPostId: null,
  } satisfies Prisma.TeamMessageBoardPostWhereInput;

  const after = yield* Effect.transposeMapOption(Option.fromNullable(cursor), (id) =>
    withSafeToolFailure(
      db.teamMessageBoardPost.findFirst({
        where: { id, ...postWhere },
        select: { id: true, createdAt: true, card: { select: { lastMessageAt: true } } },
      }),
    ).pipe(
      Effect.andThen(Option.fromNullable),
      Effect.map((row) => ({ at: row.card?.lastMessageAt ?? row.createdAt, id: row.id })),
      Effect.catchTag(
        "NoSuchElementException",
        () =>
          new InvalidGetConversationsCursorError({
            cursor: id,
            message:
              "The conversation cursor is invalid for this selection. Use nextCursor from the previous page with the same circle selection and filters.",
          }),
      ),
    ),
  );
  const cardsAfter = Option.match(after, {
    onNone: () => [],
    onSome: ({ at, id }) => [
      { OR: [{ lastMessageAt: { lt: at } }, { lastMessageAt: at, id: { lt: id } }] },
    ],
  });
  const postsAfter = Option.match(after, {
    onNone: () => [],
    onSome: ({ at, id }) => [
      { OR: [{ createdAt: { lt: at } }, { createdAt: at, id: { lt: id } }] },
    ],
  });

  const [cards, posts] = yield* withSafeToolFailure(
    Effect.all(
      [
        db.conversationCard.findMany({
          where: {
            post: postWhere,
            AND: [...conversationListWhere({ filters, now, subject: currentUser }), ...cardsAfter],
          },
          select: { ...CARD_SUMMARY_SELECT, id: true, post: { select: POST_LIST_SELECT } },
          orderBy: [{ lastMessageAt: "desc" }, { id: "desc" }],
          take: pageSize + 1,
        }),
        Effect.if(hasCardFilters(filters), {
          onTrue: () => Effect.succeed(Array.empty<ListedPost>()),
          onFalse: () =>
            db.teamMessageBoardPost.findMany({
              where: { ...postWhere, card: { is: null }, AND: postsAfter },
              select: POST_LIST_SELECT,
              orderBy: [{ createdAt: "desc" }, { id: "desc" }],
              take: pageSize + 1,
            }),
        }),
      ],
      { concurrency: 2 },
    ),
  );
  const listed = Array.sort(
    [
      ...Array.map(
        cards,
        ({ post, ...card }): Listed => ({
          at: card.lastMessageAt,
          card: Option.some(card),
          post,
        }),
      ),
      ...Array.map(posts, (post): Listed => ({ at: post.createdAt, card: Option.none(), post })),
    ],
    newestFirst,
  );
  const page = Array.take(listed, pageSize);
  const hasMore = listed.length > pageSize;
  const conversations = yield* withSafeToolFailure(Effect.forEach(page, listedConversation));

  return {
    conversations,
    hasMore,
    nextCursor: pipe(
      Array.last(page),
      Option.filter(() => hasMore),
      Option.map(({ post }) => post.id),
      Option.getOrUndefined,
    ),
  };
});
