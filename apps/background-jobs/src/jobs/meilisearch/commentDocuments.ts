import type { Prisma } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { assert } from "@reintersect/effect/utils";
import { convertToMarkdown, convertToText } from "@reintersect/tiptap/utils";
import { Effect, Option } from "effect";

const COMMENT_SEARCH_INCLUDE = {
  author: { include: { user: true } },
  post: { include: { team: true } },
} as const;

type SearchComment = Prisma.TeamMessageBoardPostCommentGetPayload<{
  include: typeof COMMENT_SEARCH_INCLUDE;
}>;

const buildCommentDocument = Effect.fn("meilisearch.buildCommentDocument")(function* (
  comment: SearchComment,
) {
  const { getFileIfKey } = yield* S3Service;
  yield* assert(comment.author.user.firstName, "Author first name is required");
  yield* assert(comment.author.user.lastName, "Author last name is required");
  yield* assert(comment.post.aiGeneratedSummary, "Post AI summary is required");

  const content = comment.content as JSONContent;

  return {
    id: comment.id,
    orgId: comment.post.team.orgId,
    teamId: comment.post.team.id,
    teamSlug: comment.post.team.slug,
    teamEmoji: comment.post.team.emoji,
    teamName: comment.post.team.name,
    postId: comment.postId,
    createdAt: Math.floor(comment.createdAt.getTime() / 1000),
    content: comment.content,
    contentMarkdown: yield* convertToMarkdown("comments", content),
    contentWithoutMarkdown: yield* convertToText("comments", content),
    authorFirstName: comment.author.user.firstName!,
    authorLastName: comment.author.user.lastName!,
    authorEmail: comment.author.user.email,
    authorAvatar: yield* getFileIfKey({ key: comment.author.user.image }),
    authorSubtitle: comment.author.subtitle ?? undefined,
    repliesToPostId: comment.postId,
    repliesToPostTitleMarkdown: yield* convertToMarkdown(
      "title",
      comment.post.title as JSONContent,
    ),
    repliesToPostSummaryMarkdown: comment.post.aiGeneratedSummary!,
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
