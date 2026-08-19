import type { Prisma } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { convertToMarkdown, convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, Either, Option } from "effect";
import removeMarkdown from "remove-markdown";
import { getNextReindexCursor, getReindexWhere, REINDEX_PAGE_SIZE } from "./reindexPage";

const POST_SEARCH_INCLUDE = {
  author: {
    select: {
      user: { select: { firstName: true, lastName: true } },
    },
  },
  team: { select: { orgId: true } },
} as const;

type SearchPost = Prisma.TeamMessageBoardPostGetPayload<{
  include: typeof POST_SEARCH_INCLUDE;
}>;

const buildPostDocument = Effect.fn("meilisearch.buildPostDocument")(function* (post: SearchPost) {
  const title = post.title as JSONContent;
  const content = post.content as JSONContent;
  const summary = post.aiGeneratedSummary ?? "";

  return {
    id: post.id,
    orgId: post.team.orgId,
    teamId: post.teamId,
    author: post.authorId,
    authorName: `${post.author.user.firstName ?? ""} ${post.author.user.lastName ?? ""}`.trim(),
    circle: post.teamId,
    title: post.title,
    titleMarkdown: yield* convertToMarkdown("title", title),
    titleWithoutMarkdown: yield* convertToPlainText("title", title),
    content: post.content,
    contentMarkdown: yield* convertToMarkdown("posts", content),
    contentWithoutMarkdown: yield* convertToPlainText("posts", content),
    summary,
    summaryWithoutMarkdown: removeMarkdown(summary),
    betterTitle: post.aiGeneratedTitle ?? "",
    createdAt: Math.floor(post.createdAt.getTime() / 1000),
  };
});

export const loadPostDocument = Effect.fn("meilisearch.loadPostDocument")(function* (
  postId: string,
) {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost
    .findUnique({ where: { id: postId }, include: POST_SEARCH_INCLUDE })
    .pipe(Effect.map(Option.fromNullable));

  return yield* Option.match(post, {
    onNone: () => Effect.succeed(Option.none()),
    onSome: (value) => buildPostDocument(value).pipe(Effect.map(Option.some)),
  });
});

export const loadPostDocumentsPage = Effect.fn("meilisearch.loadPostDocumentsPage")(function* (
  cursor: Option.Option<string>,
) {
  const db = yield* PrismaService;

  const posts = yield* db.teamMessageBoardPost.findMany({
    include: POST_SEARCH_INCLUDE,
    orderBy: { id: "asc" },
    take: REINDEX_PAGE_SIZE,
    where: getReindexWhere(cursor),
  });
  const results = yield* Effect.forEach(posts, (post) =>
    buildPostDocument(post).pipe(
      Effect.map((document) => Either.right(document)),
      Effect.catchTags({
        ConvertToTextError: ({ _tag }) =>
          Effect.succeed(Either.left({ errorTag: _tag, id: post.id })),
        MarkdownConvertError: ({ _tag }) =>
          Effect.succeed(Either.left({ errorTag: _tag, id: post.id })),
      }),
    ),
  );

  return {
    documents: Array.getRights(results),
    nextCursor: getNextReindexCursor(posts),
    skipped: Array.getLefts(results),
  };
});

export const loadLivePostDocumentIds = Effect.fn("meilisearch.loadLivePostDocumentIds")(function* (
  documentIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  const posts = yield* db.teamMessageBoardPost.findMany({
    select: { id: true },
    where: { id: { in: Array.fromIterable(documentIds) } },
  });
  return Array.map(posts, ({ id }) => id);
});
