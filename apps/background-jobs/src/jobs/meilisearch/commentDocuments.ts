import type { Prisma } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { convertToMarkdown, convertToText } from "@reintersect/tiptap/utils";
import { Effect, Option } from "effect";

const COMMENT_SEARCH_INCLUDE = {
  post: { include: { team: { select: { id: true, orgId: true } } } },
} as const;

type SearchComment = Prisma.TeamMessageBoardPostCommentGetPayload<{
  include: typeof COMMENT_SEARCH_INCLUDE;
}>;

const buildCommentDocument = Effect.fn("meilisearch.buildCommentDocument")(function* (
  comment: SearchComment,
) {
  const content = comment.content as JSONContent;

  return {
    id: comment.id,
    orgId: comment.post.team.orgId,
    teamId: comment.post.team.id,
    postId: comment.postId,
    author: comment.authorId,
    circle: comment.post.team.id,
    post: comment.postId,
    createdAt: Math.floor(comment.createdAt.getTime() / 1000),
    content: comment.content,
    contentMarkdown: yield* convertToMarkdown("comments", content),
    contentWithoutMarkdown: yield* convertToText("comments", content),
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
