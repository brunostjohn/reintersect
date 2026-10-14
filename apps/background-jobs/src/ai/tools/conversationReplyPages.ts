import { type Prisma, PrismaService } from "@reintersect/database";
import { Array, Effect, Option, pipe } from "effect";
import { InvalidConversationReplyCursorError, REPLY_SELECT } from "#ai/tools/conversationReplies";
import { withSafeToolFailure } from "#ai/tools/lib";

interface ReplyCursorCheckOptions {
  readonly conversationId: string;
  readonly cursor: Option.Option<string>;
  readonly guidance: string;
  readonly where: Prisma.TeamMessageBoardPostCommentWhereInput;
}

const checkReplyCursor = Effect.fn("ai.GetConversation.checkReplyCursor")(function* ({
  conversationId,
  cursor,
  guidance,
  where,
}: ReplyCursorCheckOptions) {
  const db = yield* PrismaService;

  yield* Effect.transposeMapOption(cursor, (id) =>
    withSafeToolFailure(
      db.teamMessageBoardPostComment.findFirst({ where: { id, ...where }, select: { id: true } }),
    ).pipe(
      Effect.andThen(Option.fromNullable),
      Effect.catchTag(
        "NoSuchElementException",
        () =>
          new InvalidConversationReplyCursorError({
            conversationId,
            cursor: id,
            guidance,
            message: guidance,
          }),
      ),
    ),
  );
});

export interface ReplyPageOptions {
  readonly circleWhere: Prisma.TeamWhereInput;
  readonly conversationId: string;
  readonly pageSize: number;
  readonly replyScope: Prisma.TeamMessageBoardPostCommentWhereInput;
}

const repliesWhere = ({ circleWhere, conversationId, replyScope }: ReplyPageOptions) => ({
  postId: conversationId,
  post: { team: circleWhere },
  ...replyScope,
});

export interface FirstReplyPageOptions extends ReplyPageOptions {
  readonly replyCursor: string | null | undefined;
}

export const firstReplyPage = Effect.fn("ai.GetConversation.replyPage")(function* (
  options: FirstReplyPageOptions,
) {
  const db = yield* PrismaService;

  const where = repliesWhere(options);

  yield* checkReplyCursor({
    conversationId: options.conversationId,
    cursor: Option.fromNullable(options.replyCursor),
    guidance:
      "The reply cursor is invalid for this conversation. Use nextReplyCursor from the previous page of this conversation.",
    where,
  });

  const rows = yield* withSafeToolFailure(
    db.teamMessageBoardPostComment.findMany({
      where,
      select: REPLY_SELECT,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: options.pageSize + 1,
      cursor: options.replyCursor ? { id: options.replyCursor } : undefined,
    }),
  );

  return {
    hasMoreReplies: rows.length > options.pageSize,
    nextReplyCursor: rows.at(options.pageSize)?.id,
    pageRows: rows.slice(0, options.pageSize),
  };
});

export interface LatestReplyPageOptions extends ReplyPageOptions {
  readonly before: string | undefined;
}

export const latestReplyPage = Effect.fn("ai.GetConversation.latestReplyPage")(function* (
  options: LatestReplyPageOptions,
) {
  const db = yield* PrismaService;

  const where = repliesWhere(options);
  const before = Option.fromNullable(options.before);

  yield* checkReplyCursor({
    conversationId: options.conversationId,
    cursor: before,
    guidance:
      "The before cursor is invalid for this conversation. Use earlierReplyCursor from the previous page of this conversation.",
    where,
  });

  const rows = yield* withSafeToolFailure(
    db.teamMessageBoardPostComment.findMany({
      where,
      select: REPLY_SELECT,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: options.pageSize + 1,
      ...Option.match(before, {
        onNone: () => ({}),
        onSome: (id) => ({ cursor: { id }, skip: 1 }),
      }),
    }),
  );
  const pageRows = pipe(rows, Array.take(options.pageSize), Array.reverse);
  const hasEarlierReplies = rows.length > options.pageSize;

  return {
    hasEarlierReplies,
    earlierReplyCursor: pipe(
      Array.head(pageRows),
      Option.filter(() => hasEarlierReplies),
      Option.map(({ id }) => id),
    ),
    pageRows,
  };
});
