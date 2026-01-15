import { Effect, Schema } from "effect";

import { PrismaService } from "@reintersect/database";
import { S3Service, MeilisearchService } from "@/services";

import { createJob } from "@/worker/lib/jobs";

import { JsonValue } from "@reintersect/database";
import { JSONContent } from "@tiptap/core";
import { assert } from "@/effectUtils";
import { convertToMarkdown, convertToText } from "@/postUtils";

export const AddCommentToMeilisearch = createJob({
  id: "add-comment-to-meilisearch",
  payload: Schema.Struct({
    commentId: Schema.String,
    mutationId: Schema.Option(Schema.String),
  }),
  run: Effect.fn("AddCommentToMeilisearchJob.run")(function* ({ commentId, mutationId }) {
    const db = yield* PrismaService;
    const { getFile } = yield* S3Service;
    const meilisearch = yield* MeilisearchService;

    // TODO: the mutation awaiter thingey doesn't have its impl on the mutation request side yet
    // yield* awaitMutation(mutationId);

    yield* Effect.annotateCurrentSpan({ commentId });

    const comment = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
      where: { id: commentId },
      include: {
        post: {
          include: { team: true },
        },
        author: {
          include: {
            user: true,
          },
        },
      },
    });

    yield* Effect.annotateCurrentSpan({ comment });

    yield* assert(comment.author.user.firstName, "Author first name is required");
    yield* assert(comment.author.user.lastName, "Author last name is required");
    yield* assert(comment.post.aiGeneratedSummary, "Post ai generated summary is required");

    yield* meilisearch.comments.addDocument({
      id: commentId,
      orgId: comment.post.team.orgId,
      teamId: comment.post.team.id,
      teamSlug: comment.post.team.slug,
      teamEmoji: comment.post.team.emoji,
      teamName: comment.post.team.name,
      postId: comment.postId,
      createdAt: Math.floor(new Date(Date.now()).getTime() / 1000),
      content: comment.content as JsonValue,
      contentMarkdown: yield* convertToMarkdown("comments", comment.content as JSONContent),
      contentWithoutMarkdown: yield* convertToText("comments", comment.content as JSONContent),
      authorFirstName: comment.author.user.firstName!,
      authorLastName: comment.author.user.lastName!,
      authorEmail: comment.author.user.email,
      authorAvatar: yield* getFile({ key: comment.author.user.image }),
      authorSubtitle: comment.author.subtitle ?? undefined,
      repliesToPostId: comment.postId,
      repliesToPostTitleMarkdown: yield* convertToMarkdown(
        "title",
        comment.post.title as JSONContent
      ),
      repliesToPostSummaryMarkdown: comment.post.aiGeneratedSummary!,
    });
  }),
});
