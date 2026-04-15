import { BackgroundJobs, CreateReplyDeleteKey, Notifications } from "@reintersect/background-jobs";
import { TransactionService } from "@reintersect/effect/clientServices";
import { MeilisearchService, PosthogService } from "@reintersect/effect/services";
import { assertCuid, defer, isValidTiptapContent } from "@reintersect/effect/utils";
import { Effect, Option, Schema } from "effect";
import { commentClientMutators } from "@/mutations/client/comment";
import { scheduleTopCommentersRecomputation } from "@/mutations/server/comment.utils";
import { builder } from "@/zero/builder";
import { defineServerEffectMutator } from "@/zero/effect/server";
import {
  associateUploads,
  deleteAssociatedUploads,
  inAccessibleTeamBySession,
} from "@/zero/helpers";

const TOP_COMMENTERS_LIMIT = 3;

export const commentServerMutators = {
  subscribeThread: defineServerEffectMutator(
    Schema.Struct({
      commentId: Schema.String,
      id: Schema.String,
      receiveNotifications: Schema.Boolean,
    }),
    Effect.fn("comment.subscribeThread.server")(function* ({ args: { id, ...restArgs }, ctx }) {
      yield* assertCuid(id);
      yield* commentClientMutators.subscribeThread.effect({ args: { id, ...restArgs }, ctx });
    }),
  ),
  delete: defineServerEffectMutator(
    Schema.Struct({
      id: Schema.String,
    }),
    Effect.fn("comment.delete.server")(function* ({ args: { id }, ctx }) {
      const meilisearch = yield* MeilisearchService;
      const schedule = yield* BackgroundJobs;
      const tx = yield* TransactionService;

      const comment = yield* tx
        .run(builder.teamMessageBoardPostComment.where("id", "=", id).one())
        .pipe(Effect.andThen(Option.fromNullable));

      yield* commentClientMutators.delete.effect({ args: { id }, ctx });

      const authorInTop = yield* tx
        .run(
          builder.teamMessageBoardPostTopCommenter
            .where("postId", "=", comment.postId)
            .where("memberId", "=", comment.authorId)
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      yield* deleteAssociatedUploads("Comment", id);

      yield* scheduleTopCommentersRecomputation(comment.postId, {
        triggerNow: Option.isSome(authorInTop),
      });

      yield* defer(
        schedule("remove-notifications", {
          payload: { deleteKey: CreateReplyDeleteKey(id) },
          idempotencyKey: id,
        }),
      );
      const task = yield* meilisearch.comments.deleteDocument(id);

      yield* Effect.log(task, "Deleted comment from MeiliSearch");
    }),
  ),
  create: defineServerEffectMutator(
    Schema.Struct({
      id: Schema.String,
      postId: Schema.String,
      content: Schema.Any,
      repliesToId: Schema.optional(Schema.String),
    }),
    Effect.fn("comment.create.server")(function* ({
      args: { id, postId, content, repliesToId },
      ctx: { memberId, userId, orgId },
    }) {
      const tx = yield* TransactionService;
      const posthog = yield* PosthogService;
      const schedule = yield* BackgroundJobs;
      const notify = yield* Notifications;

      yield* assertCuid(id);

      yield* isValidTiptapContent(content);

      yield* commentClientMutators.create.effect({
        args: { id, postId, content, repliesToId },
        ctx: { memberId, userId, orgId },
      });

      const topCommenterCount = yield* tx
        .run(builder.teamMessageBoardPostTopCommenter.where("postId", "=", postId))
        .pipe(Effect.map((rows) => rows.length));

      yield* scheduleTopCommentersRecomputation(postId, {
        triggerNow: topCommenterCount < TOP_COMMENTERS_LIMIT,
      });

      const post = yield* tx
        .run(
          inAccessibleTeamBySession({
            memberId,
            userId,
            orgId,
          })(builder.teamMessageBoardPost)
            .where("id", "=", postId)
            .related("team")
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* posthog.capture({
        distinctId: userId,
        event: "message_board_post_comment_created",
        groups: {
          company: orgId,
          team: post.team!.slug,
          postId: postId,
          commentId: id,
        },
      });

      yield* associateUploads(memberId, "Comment", id, content);

      if (repliesToId) {
        yield* defer(
          notify("new-post-subreply", {
            payload: {
              replyId: id,
              repliesToId: repliesToId,
            },
            actorId: memberId,
            idempotencyKey: id,
          }),
        );
      } else {
        yield* defer(
          notify("new-post-reply", {
            payload: {
              replyId: id,
            },
            actorId: memberId,
            idempotencyKey: id,
          }),
        );
      }

      yield* defer(
        schedule("add-comment-to-meilisearch", {
          payload: { commentId: id },
          idempotencyKey: id,
        }),
      );
    }),
  ),
};
