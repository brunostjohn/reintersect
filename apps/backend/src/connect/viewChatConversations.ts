import type { Prisma } from "@reintersect/database/generatedClient";
import type { ConnectViewChatConversation } from "@reintersect/effect/schema";
import type { ViewContext } from "./viewContext";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, Option } from "effect";
import { DbError } from "#errors/index";
import { viewPath } from "./viewPaths";
import { viewTitle } from "./viewSummary";
import { visibleChatMessageFields, visiblePostsWhere, visibleReplyFields } from "./viewVisibility";

const STREAM_POST_SELECT = {
  id: true,
  title: true,
  aiGeneratedTitle: true,
  content: true,
  createdAt: true,
  author: { select: ACTOR_IDENTITY_SELECT },
} satisfies Prisma.TeamMessageBoardPostSelect;

export type ViewStreamPost = Prisma.TeamMessageBoardPostGetPayload<{
  select: typeof STREAM_POST_SELECT;
}>;

export interface ViewStreamConversation {
  readonly post: ViewStreamPost;
  readonly label: ConnectViewChatConversation;
}

const conversationsFailure = () =>
  new DbError({ message: "Failed to load the shared conversations" });

export interface LoadStreamConversationsOptions {
  readonly context: ViewContext;
  readonly postIds: ReadonlyArray<string>;
}

export const loadStreamConversations = Effect.fn("connect.view.streamConversations")(function* ({
  context,
  postIds,
}: LoadStreamConversationsOptions) {
  const db = yield* PrismaService;

  const ids = Array.dedupe(postIds);

  if (!Array.isNonEmptyReadonlyArray(ids)) return HashMap.empty<string, ViewStreamConversation>();

  const posts = yield* db.teamMessageBoardPost
    .findMany({
      where: { id: { in: ids }, ...visiblePostsWhere(context.visibility) },
      select: STREAM_POST_SELECT,
    })
    .pipe(Effect.mapError(conversationsFailure));
  const conversations = yield* Effect.forEach(posts, (post) =>
    Effect.map(
      viewTitle(post),
      (title) =>
        [
          post.id,
          {
            post,
            label: {
              id: post.id,
              title,
              viewerPath: viewPath({ context, target: { postId: post.id, replyId: null } }),
            },
          } satisfies ViewStreamConversation,
        ] as const,
    ),
  );

  return HashMap.fromIterable(conversations);
});

export interface ViewConversationActivity {
  readonly count: number;
  readonly latest: Option.Option<Date>;
}

interface ActivityCountsOptions {
  readonly postIds: ReadonlyArray<string>;
  readonly where: Prisma.TeamMessageBoardPostCommentWhereInput;
}

const activityCounts = Effect.fn("connect.view.conversationActivity")(function* ({
  postIds,
  where,
}: ActivityCountsOptions) {
  const db = yield* PrismaService;

  const ids = Array.dedupe(postIds);

  if (!Array.isNonEmptyReadonlyArray(ids)) return HashMap.empty<string, ViewConversationActivity>();

  const rows = yield* db.teamMessageBoardPostComment
    .groupBy({
      by: ["postId"],
      where: { postId: { in: ids }, ...where },
      _count: { _all: true },
      _max: { createdAt: true },
    })
    .pipe(Effect.mapError(conversationsFailure));

  return HashMap.fromIterable(
    Array.filterMap(rows, ({ postId, _count, _max }) =>
      Option.map(
        Option.fromNullable(postId),
        (id) =>
          [
            id,
            { count: _count._all, latest: Option.fromNullable(_max.createdAt) },
          ] as const satisfies readonly [string, ViewConversationActivity],
      ),
    ),
  );
});

export interface LoadConversationActivityOptions {
  readonly context: ViewContext;
  readonly postIds: ReadonlyArray<string>;
}

export const loadReplyActivity = ({ context, postIds }: LoadConversationActivityOptions) =>
  activityCounts({
    postIds,
    where: { event: { is: { kind: "reply" } }, ...visibleReplyFields(context.visibility) },
  });

export const loadMessageActivity = ({ context, postIds }: LoadConversationActivityOptions) =>
  activityCounts({ postIds, where: visibleChatMessageFields(context.visibility.until) });

const STARTER_SELECT = {
  id: true,
  postId: true,
  content: true,
  createdAt: true,
  saidAt: true,
  author: { select: ACTOR_IDENTITY_SELECT },
} satisfies Prisma.TeamMessageBoardPostCommentSelect;

type StarterRow = Prisma.TeamMessageBoardPostCommentGetPayload<{ select: typeof STARTER_SELECT }>;

export interface ViewConversationOpening {
  readonly author: StarterRow["author"];
  readonly createdAt: Date;
  readonly content: StarterRow["content"];
}

const toOpening = ({ author, content, createdAt, saidAt }: StarterRow) =>
  ({ author, content, createdAt: saidAt ?? createdAt }) satisfies ViewConversationOpening;

export interface LoadConversationOpeningsOptions {
  readonly context: ViewContext;
  readonly messageIds: ReadonlyArray<string>;
}

export const loadConversationOpenings = Effect.fn("connect.view.conversationOpenings")(function* ({
  context,
  messageIds,
}: LoadConversationOpeningsOptions) {
  const db = yield* PrismaService;

  const ids = Array.dedupe(messageIds);

  if (!Array.isNonEmptyReadonlyArray(ids)) return HashMap.empty<string, ViewConversationOpening>();

  const rows = yield* db.teamMessageBoardPostComment
    .findMany({
      where: { id: { in: ids }, ...visibleChatMessageFields(context.visibility.until) },
      select: STARTER_SELECT,
    })
    .pipe(Effect.mapError(conversationsFailure));

  return HashMap.fromIterable(
    Array.filterMap(rows, (row) =>
      Option.map(Option.fromNullable(row.postId), (postId) => [postId, toOpening(row)] as const),
    ),
  );
});

export interface LoadConversationOpeningOptions {
  readonly context: ViewContext;
  readonly postId: string;
}

export const loadConversationOpening = Effect.fn("connect.view.conversationOpening")(function* ({
  context,
  postId,
}: LoadConversationOpeningOptions) {
  const db = yield* PrismaService;

  return yield* db.teamMessageBoardPostComment
    .findFirst({
      where: { postId, ...visibleChatMessageFields(context.visibility.until) },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: STARTER_SELECT,
    })
    .pipe(
      Effect.mapError(conversationsFailure),
      Effect.map((row) => Option.map(Option.fromNullable(row), toOpening)),
    );
});
