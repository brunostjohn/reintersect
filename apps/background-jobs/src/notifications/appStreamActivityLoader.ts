import type { JSONContent } from "@tiptap/core";
import { type Prisma, PrismaService } from "@reintersect/database";
import { Array, Effect, Option, Order, pipe } from "effect";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";

const APP_STREAM_NOTIFICATION_TITLES = 5;

interface AppStreamEpisodeLatest {
  content: JSONContent;
  kind: "conversation" | "reply";
  occurredAt: Date;
  postId: string;
  title: string;
}

interface AppStreamEpisodeConversation {
  postId: string;
  title: string;
}

export interface AppStreamEpisode {
  conversationCount: number;
  conversations: AppStreamEpisodeConversation[];
  eventCount: number;
  latest: AppStreamEpisodeLatest;
  newConversationCount: number;
}

const byOccurredAt = Order.mapInput(
  Order.Date,
  ({ occurredAt }: AppStreamEpisodeLatest) => occurredAt,
);

interface LoadAppStreamEpisodeOptions {
  after: Date | undefined;
  appStreamId: string;
  from: Date;
  through: Date;
}

export const loadAppStreamEpisode = Effect.fn("AppStreamActivityNotification.loadEpisode")(
  function* ({ after, appStreamId, from, through }: LoadAppStreamEpisodeOptions) {
    const db = yield* PrismaService;

    const createdAt = { gt: after, gte: from, lte: through };
    const postWhere = {
      appStreamId,
      createdAt,
      promotedAt: null,
    } satisfies Prisma.TeamMessageBoardPostWhereInput;
    const replyWhere = {
      ...PUBLISHED_COMMENT,
      author: { appStreamId },
      createdAt,
      post: { appStreamId, promotedAt: null },
    } satisfies Prisma.TeamMessageBoardPostCommentWhereInput;
    const [newPosts, repliesByPost, latestPost, latestReply] = yield* Effect.all([
      db.teamMessageBoardPost.findMany({ where: postWhere, select: { id: true } }),
      db.teamMessageBoardPostComment.groupBy({
        by: ["postId"],
        where: replyWhere,
        _count: { _all: true },
      }),
      db.teamMessageBoardPost.findFirst({
        where: postWhere,
        orderBy: { createdAt: "desc" },
        select: { aiGeneratedTitle: true, content: true, createdAt: true, id: true },
      }),
      db.teamMessageBoardPostComment.findFirst({
        where: replyWhere,
        orderBy: { createdAt: "desc" },
        select: {
          content: true,
          createdAt: true,
          post: { select: { aiGeneratedTitle: true, id: true } },
        },
      }),
    ]);
    const candidates = Array.getSomes([
      pipe(
        Option.fromNullable(latestPost),
        Option.map(
          (post): AppStreamEpisodeLatest => ({
            content: post.content,
            kind: "conversation",
            occurredAt: post.createdAt,
            postId: post.id,
            title: post.aiGeneratedTitle ?? "",
          }),
        ),
      ),
      pipe(
        Option.fromNullable(latestReply),
        Option.flatMap((reply) =>
          Option.map(
            Option.fromNullable(reply.post),
            (post): AppStreamEpisodeLatest => ({
              content: reply.content,
              kind: "reply",
              occurredAt: reply.createdAt,
              postId: post.id,
              title: post.aiGeneratedTitle ?? "",
            }),
          ),
        ),
      ),
    ]);
    if (!Array.isNonEmptyReadonlyArray(candidates)) return Option.none<AppStreamEpisode>();

    const conversationIds = pipe(
      newPosts,
      Array.map(({ id }) => id),
      Array.union(
        pipe(
          repliesByPost,
          Array.filterMap(({ postId }) => Option.fromNullable(postId)),
        ),
      ),
    );
    const conversations = yield* db.teamMessageBoardPost.findMany({
      where: { id: { in: conversationIds } },
      orderBy: [{ lastAppActivityAt: "desc" }, { id: "desc" }],
      take: APP_STREAM_NOTIFICATION_TITLES,
      select: { aiGeneratedTitle: true, id: true },
    });

    return Option.some<AppStreamEpisode>({
      conversationCount: conversationIds.length,
      conversations: pipe(
        conversations,
        Array.map(({ aiGeneratedTitle, id }) => ({ postId: id, title: aiGeneratedTitle ?? "" })),
      ),
      eventCount: Array.reduce(
        repliesByPost,
        newPosts.length,
        (total, { _count }) => total + _count._all,
      ),
      latest: Array.max(candidates, byOccurredAt),
      newConversationCount: newPosts.length,
    });
  },
);
