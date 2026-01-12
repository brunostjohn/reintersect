import { Activity, Workflow } from "@effect/workflow";
import { Effect, Option, Schema } from "effect";
import { JsonValue, PrismaService } from "@reintersect/database";
import { assert, AssertionError } from "@/effectUtils";
import { convertToMarkdown } from "@/markdownConvert";
import { JSONContent } from "@tiptap/core";
import removeMarkdown from "remove-markdown";
import { MeilisearchError, MeilisearchService, S3Service } from "@/services";

class DbError extends Schema.TaggedError<DbError>("DbError")("DbError", {
  message: Schema.String,
}) {}

export const AddCommentToMeilisearchWorkflow = Workflow.make({
  name: "AddCommentToMeilisearch",
  success: Schema.Struct({
    taskUid: Schema.Number,
    indexUid: Schema.Option(Schema.String),
    status: Schema.String,
    type: Schema.String,
    enqueuedAt: Schema.String,
  }),
  payload: {
    commentId: Schema.String,
  },
  error: Schema.Union(DbError, AssertionError, MeilisearchError),
  idempotencyKey: ({ commentId }) => commentId,
});

export const AddCommentToMeilisearchLayer = AddCommentToMeilisearchWorkflow.toLayer(
  Effect.fn("AddCommentToMeilisearchWorkflow")(function* ({ commentId }) {
    const comment = yield* Activity.make({
      name: "FindComment",
      error: Schema.Union(DbError, AssertionError),
      success: Schema.Struct({
        id: Schema.String,
        orgId: Schema.String,
        teamId: Schema.String,
        teamSlug: Schema.String,
        teamEmoji: Schema.String,
        teamName: Schema.String,
        postId: Schema.String,
        createdAt: Schema.Number,
        content: Schema.Any,
        contentMarkdown: Schema.String,
        contentWithoutMarkdown: Schema.String,
        authorFirstName: Schema.String,
        authorLastName: Schema.String,
        authorEmail: Schema.String,
        authorAvatar: Schema.String,
        authorSubtitle: Schema.String,
        repliesToPostId: Schema.String,
        repliesToPostTitleMarkdown: Schema.String,
        repliesToPostSummaryMarkdown: Schema.String,
      }),
      execute: Effect.gen(function* () {
        const db = yield* PrismaService;
        const { getFile } = yield* S3Service;

        yield* Effect.annotateCurrentSpan({ commentId });
        yield* Effect.log("Finding comment");

        const comment = yield* db.teamMessageBoardPostComment
          .findFirstOrThrow({
            where: { id: commentId },
            include: {
              post: {
                include: {
                  team: true,
                },
              },
              author: {
                include: {
                  user: true,
                },
              },
            },
          })
          .pipe(Effect.mapError((e) => new DbError({ message: e.message })));

        yield* assert(comment.author.user.firstName, "Author first name is required");
        yield* assert(comment.author.user.lastName, "Author last name is required");
        yield* assert(comment.post.aiGeneratedSummary, "Post ai generated summary is required");

        yield* Effect.log("Comment found");

        return {
          id: commentId,
          orgId: comment.post.team.orgId,
          teamId: comment.post.team.id,
          teamSlug: comment.post.team.slug,
          teamEmoji: comment.post.team.emoji,
          teamName: comment.post.team.name,
          postId: comment.postId,
          createdAt: Math.floor(new Date(Date.now()).getTime() / 1000),
          content: comment.content as JsonValue,
          contentMarkdown: convertToMarkdown(comment.content as JSONContent, "comments"),
          contentWithoutMarkdown: removeMarkdown(
            convertToMarkdown(comment.content as JSONContent, "comments")
          ),
          authorFirstName: comment.author.user.firstName!,
          authorLastName: comment.author.user.lastName!,
          authorEmail: comment.author.user.email,
          authorAvatar: yield* getFile({ key: comment.author.user.image }),
          authorSubtitle: comment.author.subtitle ?? "",
          repliesToPostId: comment.postId,
          repliesToPostTitleMarkdown: convertToMarkdown(comment.post.title as JSONContent, "title"),
          repliesToPostSummaryMarkdown: comment.post.aiGeneratedSummary!,
        };
      }).pipe(Effect.withSpan("FindComment")),
    }).pipe(Activity.retry({ times: 5 }));

    const task = yield* Activity.make({
      name: "AddToMeilisearch",
      error: Schema.Union(MeilisearchError, AssertionError),
      success: Schema.Struct({
        taskUid: Schema.Number,
        indexUid: Schema.Option(Schema.String),
        status: Schema.String,
        type: Schema.String,
        enqueuedAt: Schema.String,
      }),
      execute: Effect.gen(function* () {
        const meilisearch = yield* MeilisearchService;

        const { taskUid, indexUid, status, type, enqueuedAt } =
          yield* meilisearch.comments.addDocument(comment);

        yield* Effect.log("Document added to Meilisearch");
        yield* Effect.annotateCurrentSpan({ taskUid, indexUid, status, type, enqueuedAt });

        return {
          taskUid,
          indexUid: indexUid ? Option.some(indexUid) : Option.none(),
          status,
          type,
          enqueuedAt,
        };
      }).pipe(Effect.withSpan("AddToMeilisearch")),
    });

    return task;
  })
);
