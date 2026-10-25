import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Option, pipe, Schema } from "effect";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";

export const STAMP_REPLIES_PER_STEP = 5000;

const STAMP_POSTS_PER_STEP = 500;

export const StampCursorSchema = Schema.Struct({
  after: Schema.NullOr(Schema.String),
  reply: Schema.NullOr(
    Schema.Struct({ postId: Schema.String, createdAt: Schema.Number, id: Schema.String }),
  ),
});

type StampCursor = typeof StampCursorSchema.Type;

type StampedReply = NonNullable<StampCursor["reply"]>;

interface StampedRow {
  readonly id: string;
  readonly postId: string | null;
  readonly createdAt: Date;
}

const STAMPED_ROW_SELECT = { id: true, postId: true, createdAt: true } as const;

interface StampRowsOptions {
  readonly teamId: string;
  readonly cutoff: Date;
  readonly replyIds: ReadonlyArray<string>;
  readonly postIds: ReadonlyArray<string>;
}

const stampRows = Effect.fn("backfills.circleChatSurfaces.stampRows")(function* ({
  teamId,
  cutoff,
  replyIds,
  postIds,
}: StampRowsOptions) {
  const db = yield* PrismaService;

  const comments = yield* db.$executeRaw(Prisma.sql`
    UPDATE "TeamMessageBoardPostComment"
    SET "teamId" = ${teamId}
    WHERE "id" = ANY(${[...replyIds]}::text[])
      AND "teamId" IS NULL
  `);
  const replyUploads = yield* db.$executeRaw(Prisma.sql`
    UPDATE "fileUploads" upload
    SET "teamId" = reply."teamId",
        "commentId" = reply."id"
    FROM "TeamMessageBoardPostComment" reply
    WHERE reply."id" = ANY(${[...replyIds]}::text[])
      AND reply."teamId" IS NOT NULL
      AND upload."uploadLocation" = 'Comment'
      AND upload."locationId" = reply."id"
      AND upload."commentId" IS NULL
      AND upload."createdAt" <= ${cutoff}::timestamp(3)
  `);
  const postUploads = yield* db.$executeRaw(Prisma.sql`
    UPDATE "fileUploads"
    SET "teamId" = ${teamId}
    WHERE "uploadLocation" = 'Post'
      AND "locationId" = ANY(${[...postIds]}::text[])
      AND "teamId" IS NULL
      AND "createdAt" <= ${cutoff}::timestamp(3)
  `);

  return { comments, uploads: replyUploads + postUploads };
});

const cursorAt = (row: StampedRow) =>
  Option.map(Option.fromNullable(row.postId), (postId) => ({
    postId,
    createdAt: row.createdAt.getTime(),
    id: row.id,
  }));

interface StampStepOptions {
  readonly teamId: string;
  readonly cutoff: Date;
  readonly cursor: StampCursor;
}

const stampPostTail = Effect.fn("backfills.circleChatSurfaces.stampPostTail")(function* (
  { teamId, cutoff, cursor }: StampStepOptions,
  reply: StampedReply,
) {
  const db = yield* PrismaService;

  const after = new Date(reply.createdAt);
  const replies = yield* db.teamMessageBoardPostComment.findMany({
    where: {
      ...PUBLISHED_COMMENT,
      postId: reply.postId,
      createdAt: { gte: after, lte: cutoff },
      OR: [{ createdAt: { gt: after } }, { id: { gt: reply.id } }],
    },
    select: STAMPED_ROW_SELECT,
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: STAMP_REPLIES_PER_STEP,
  });
  const postDone = replies.length < STAMP_REPLIES_PER_STEP;
  const stamped = yield* stampRows({
    teamId,
    cutoff,
    replyIds: Array.map(replies, ({ id }) => id),
    postIds: postDone ? [reply.postId] : [],
  });

  return {
    ...stamped,
    finished: false,
    cursor: postDone
      ? { after: reply.postId, reply: null }
      : {
          after: cursor.after,
          reply: Option.getOrNull(Option.flatMap(Array.last(replies), cursorAt)),
        },
  };
});

const stampPostBatch = Effect.fn("backfills.circleChatSurfaces.stampPostBatch")(function* ({
  teamId,
  cutoff,
  cursor,
}: StampStepOptions) {
  const db = yield* PrismaService;

  const posts = yield* db.teamMessageBoardPost.findMany({
    where: { teamId, id: cursor.after === null ? undefined : { gt: cursor.after } },
    select: { id: true },
    orderBy: { id: "asc" },
    take: STAMP_POSTS_PER_STEP,
  });
  const postIds = Array.map(posts, ({ id }) => id);
  const replies = yield* db.teamMessageBoardPostComment.findMany({
    where: { ...PUBLISHED_COMMENT, postId: { in: postIds }, createdAt: { lte: cutoff } },
    select: STAMPED_ROW_SELECT,
    orderBy: [{ postId: "asc" }, { createdAt: "asc" }, { id: "asc" }],
    take: STAMP_REPLIES_PER_STEP,
  });
  const cut = pipe(
    Array.last(replies),
    Option.filter(() => replies.length === STAMP_REPLIES_PER_STEP),
    Option.flatMap(cursorAt),
  );
  const donePostIds = Option.match(cut, {
    onNone: () => postIds,
    onSome: ({ postId }) =>
      Array.take(
        postIds,
        Option.getOrElse(
          Array.findFirstIndex(postIds, (id) => id === postId),
          () => 0,
        ),
      ),
  });
  const stamped = yield* stampRows({
    teamId,
    cutoff,
    replyIds: Array.map(replies, ({ id }) => id),
    postIds: donePostIds,
  });

  return {
    ...stamped,
    finished: Option.isNone(cut) && posts.length < STAMP_POSTS_PER_STEP,
    cursor: {
      after: Option.getOrElse(Array.last(donePostIds), () => cursor.after),
      reply: Option.getOrNull(cut),
    },
  };
});

export const stampCircleStep = (options: StampStepOptions) =>
  Option.match(Option.fromNullable(options.cursor.reply), {
    onNone: () => stampPostBatch(options),
    onSome: (reply) => stampPostTail(options, reply),
  });

interface SettleBackfilledPhasesOptions {
  readonly cardIds: ReadonlyArray<string>;
  readonly quietBefore: Date;
}

export const settleBackfilledPhases = Effect.fn("backfills.circleChatSurfaces.settlePhases")(
  function* ({ cardIds, quietBefore }: SettleBackfilledPhasesOptions) {
    const db = yield* PrismaService;

    return yield* db.$executeRaw(Prisma.sql`
      UPDATE "ConversationCard" card
      SET "phase" = state."phase",
          "phaseChangedAt" = state."changedAt",
          "engaged" = card."engaged" OR state."phase" = 'decided',
          "updatedAt" = (now() AT TIME ZONE 'UTC')
      FROM (
        SELECT fresh."id",
               CASE WHEN decision."id" IS NOT NULL THEN 'decided' ELSE 'quiet' END::"ConversationPhase" AS "phase",
               coalesce(decision."createdAt", fresh."lastMessageAt") AS "changedAt"
        FROM "ConversationCard" fresh
        JOIN "TeamMessageBoardPost" post ON post."id" = fresh."id"
        LEFT JOIN "TeamMessageBoardPostDecision" decision ON decision."id" = post."currentDecisionId"
        WHERE fresh."id" = ANY(${[...cardIds]}::text[])
          AND (decision."id" IS NOT NULL OR fresh."lastMessageAt" < ${quietBefore}::timestamp(3))
      ) state
      WHERE card."id" = state."id"
    `);
  },
);
