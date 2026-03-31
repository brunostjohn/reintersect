import { BackgroundJobs, CreateReplyDeleteKey, Notifications } from "@reintersect/background-jobs";
import { TransactionService } from "@reintersect/effect/clientServices";
import {
  MeilisearchService,
  PosthogService,
  RedisClientService,
} from "@reintersect/effect/services";
import { assertCuid } from "@reintersect/effect/utils";
import { Effect, Option, Schema } from "effect";
import { commentClientMutators } from "@/mutations/client/comment";
import { builder } from "@/zero/builder";
import { defineServerEffectMutator } from "@/zero/effect/server";
import { inAccessibleTeamBySession } from "@/zero/helpers";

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
      const redis = yield* RedisClientService;
      const tx = yield* TransactionService;

      const comment = yield* tx
        .run(builder.teamMessageBoardPostComment.where("id", "=", id).one())
        .pipe(Effect.andThen(Option.fromNullable));

      yield* commentClientMutators.delete.effect({ args: { id }, ctx });

      yield* redis.delete(`reintersect::posts::high-commenters::${comment.postId}`);

      yield* schedule("remove-notifications", {
        payload: { deleteKey: CreateReplyDeleteKey(id) },
        idempotencyKey: id,
      });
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
      const redis = yield* RedisClientService;

      yield* assertCuid(id);

      yield* commentClientMutators.create.effect({
        args: { id, postId, content, repliesToId },
        ctx: { memberId, userId, orgId },
      });

      yield* redis.delete(`reintersect::posts::high-commenters::${postId}`);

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

      if (repliesToId) {
        yield* notify("new-post-subreply", {
          payload: {
            replyId: id,
            repliesToId: repliesToId,
          },
          actorId: memberId,
          idempotencyKey: id,
        });
      } else {
        yield* notify("new-post-reply", {
          payload: {
            replyId: id,
          },
          actorId: memberId,
          idempotencyKey: id,
        });
      }

      yield* schedule("add-comment-to-meilisearch", {
        payload: { commentId: id },
        idempotencyKey: id,
      });
    }),
  ),
};
