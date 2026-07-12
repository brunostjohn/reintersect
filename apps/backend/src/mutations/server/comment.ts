import { BackgroundJobs, CreateReplyDeleteKey, Notifications } from "@reintersect/background-jobs";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { AnalyticsService, MeilisearchService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { TiptapContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import { builder } from "@reintersect/zero";
import { inAccessibleTeamBySession } from "@reintersect/zero/helpers";
import { commentClientMutators } from "@reintersect/zero/mutations";
import { Effect, Option, Schema } from "effect";
import { scheduleActivation } from "@/marketing/scheduling";
import { notifyPeopleMentionedInComment } from "@/mentions";
import { scheduleTopCommentersRecomputation } from "@/mutations/server/comment.utils";
import { defineServerEffectMutator } from "@/zero/effect/server";
import {
  associateUploads,
  deleteAssociatedUploads,
  reassociateUploads,
} from "@/zero/helpers/files";

const TOP_COMMENTERS_LIMIT = 3;

export const commentServerMutators = {
  subscribeThread: defineServerEffectMutator(
    Schema.Struct({
      commentId: Schema.String,
      id: Cuid2Schema,
      receiveNotifications: Schema.Boolean,
    }),
    Effect.fn("comment.subscribeThread.server")(function* ({ args: { id, ...restArgs }, ctx }) {
      yield* commentClientMutators.subscribeThread.effect({ args: { id, ...restArgs }, ctx });
    }),
  ),
  delete: defineServerEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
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
      id: Cuid2Schema,
      postId: Schema.String,
      content: TiptapContentSchema,
      repliesToId: Schema.optional(Schema.String),
    }),
    Effect.fn("comment.create.server")(function* ({
      args: { id, postId, content, repliesToId },
      ctx: { memberId, userId, orgId },
    }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;
      const schedule = yield* BackgroundJobs;
      const notify = yield* Notifications;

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
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const session = analytics.sessionFromCtx(
        { memberId, userId, orgId },
        { circleId: post.teamId },
      );

      yield* defer(
        notifyPeopleMentionedInComment(id, memberId, content),
        session.capture("message_board_post_comment_created", {
          comment_id: id,
          post_id: postId,
          $set_once: { first_comment_at: new Date() },
        }),
        schedule("add-comment-to-meilisearch", {
          payload: { commentId: id },
          idempotencyKey: id,
        }),
      );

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
          scheduleActivation("subreply", userId),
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
          scheduleActivation("reply", userId),
        );
      }
    }),
  ),

  edit: defineServerEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      content: TiptapContentSchema,
    }),
    Effect.fn("comment.edit.server")(function* ({
      args: { id, content },
      ctx: { memberId, ...restCtx },
    }) {
      const schedule = yield* BackgroundJobs;

      yield* commentClientMutators.edit.effect({
        args: { id, content },
        ctx: { memberId, ...restCtx },
      });

      yield* reassociateUploads(memberId, "Comment", id, content);

      yield* defer(
        schedule("add-comment-to-meilisearch", {
          payload: { commentId: id },
          idempotencyKey: `edit-${id}`,
        }),
      );
    }),
  ),
};
