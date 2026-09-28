import type { Prisma } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { convertToMarkdown, convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, Either, Option, Struct } from "effect";
import { searchAuthorFields } from "./authorFields";
import { getNextReindexCursor, getReindexWhere, REINDEX_PAGE_SIZE } from "./reindexPage";

export const COMMENT_SEARCH_INCLUDE = {
  author: { select: ACTOR_IDENTITY_SELECT },
  post: {
    include: {
      appStream: { select: { id: true, name: true } },
      team: { select: { id: true, orgId: true } },
    },
  },
} as const;

type SearchComment = Prisma.TeamMessageBoardPostCommentGetPayload<{
  include: typeof COMMENT_SEARCH_INCLUDE;
}>;

export const buildCommentDocument = Effect.fn("meilisearch.buildCommentDocument")(function* (
  comment: SearchComment,
) {
  const content = comment.content as JSONContent;
  const authorFields = yield* searchAuthorFields({
    author: comment.author,
    appStream: comment.post.appStream,
  });

  return {
    ...(authorFields.authorKind === "member"
      ? Struct.omit(authorFields, "authorName")
      : authorFields),
    id: comment.id,
    orgId: comment.post.team.orgId,
    teamId: comment.post.team.id,
    postId: comment.postId,
    ...(comment.repliesToId === null ? {} : { parentId: comment.repliesToId }),
    circle: comment.post.team.id,
    post: comment.postId,
    createdAt: Math.floor(comment.createdAt.getTime() / 1000),
    content: comment.content,
    contentMarkdown: yield* convertToMarkdown("comments", content),
    contentWithoutMarkdown: yield* convertToPlainText("comments", content),
  };
});

export const loadCommentDocument = Effect.fn("meilisearch.loadCommentDocument")(function* (
  commentId: string,
) {
  const db = yield* PrismaService;

  const comment = yield* db.teamMessageBoardPostComment
    .findUnique({ where: { id: commentId }, include: COMMENT_SEARCH_INCLUDE })
    .pipe(Effect.map(Option.fromNullable));

  return yield* Option.match(comment, {
    onNone: () => Effect.succeed(Option.none()),
    onSome: (value) => buildCommentDocument(value).pipe(Effect.map(Option.some)),
  });
});

export const loadCommentDocumentsPage = Effect.fn("meilisearch.loadCommentDocumentsPage")(
  function* (cursor: Option.Option<string>) {
    const db = yield* PrismaService;

    const comments = yield* db.teamMessageBoardPostComment.findMany({
      include: COMMENT_SEARCH_INCLUDE,
      orderBy: { id: "asc" },
      take: REINDEX_PAGE_SIZE,
      where: getReindexWhere(cursor),
    });
    const results = yield* Effect.forEach(comments, (comment) =>
      buildCommentDocument(comment).pipe(
        Effect.map((document) => Either.right(document)),
        Effect.catchTags({
          ConvertToTextError: ({ _tag }) =>
            Effect.succeed(Either.left({ errorTag: _tag, id: comment.id })),
          MarkdownConvertError: ({ _tag }) =>
            Effect.succeed(Either.left({ errorTag: _tag, id: comment.id })),
          S3Error: ({ _tag }) => Effect.succeed(Either.left({ errorTag: _tag, id: comment.id })),
        }),
      ),
    );

    return {
      documents: Array.getRights(results),
      nextCursor: getNextReindexCursor(comments),
      skipped: Array.getLefts(results),
    };
  },
);

export const loadLiveCommentDocumentIds = Effect.fn("meilisearch.loadLiveCommentDocumentIds")(
  function* (documentIds: ReadonlyArray<string>) {
    const db = yield* PrismaService;

    const comments = yield* db.teamMessageBoardPostComment.findMany({
      select: { id: true },
      where: { id: { in: Array.fromIterable(documentIds) } },
    });
    return Array.map(comments, ({ id }) => id);
  },
);
