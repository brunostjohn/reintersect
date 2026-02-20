import { type } from "arktype";
import { Effect, Option } from "effect";
import { assertCuid } from "@/effectUtils";
import { commentClientMutators } from "@/mutations/client";
import { BackgroundJobs, MeilisearchService, Notifications, PosthogService } from "@/services";
import { CreateReplyDeleteKey } from "@/worker/notifications/utils";
import { builder } from "@/zero";
import { defineServerEffectMutator } from "@/zero/effect/server";
import { TransactionService } from "@/zero/effect/txnService";
import { postHavingTeamWithActiveTeamMemberWithActiveMemberIdAndUserId } from "@/zero/utils";

export const commentServerMutators = {
  subscribeThread: defineServerEffectMutator(
    type({
      commentId: "string",
      id: "string",
      receiveNotifications: "boolean",
    }),
    Effect.fn("comment.subscribeThread.server")(function* ({ args: { id, ...restArgs }, ctx }) {
      yield* assertCuid(id);
      yield* commentClientMutators.subscribeThread.effect({ args: { id, ...restArgs }, ctx });
    }),
  ),
  delete: defineServerEffectMutator(
    type({
      id: "string",
    }),
    Effect.fn("comment.delete.server")(function* ({ args: { id }, ctx }) {
      const meilisearch = yield* MeilisearchService;
      const schedule = yield* BackgroundJobs;

      yield* commentClientMutators.delete.effect({ args: { id }, ctx });

      yield* schedule("remove-notifications", {
        payload: { deleteKey: CreateReplyDeleteKey(id) },
        idempotencyKey: id,
      });
      const task = yield* meilisearch.comments.deleteDocument(id);

      yield* Effect.log(task, "Deleted comment from MeiliSearch");
    }),
  ),
  create: defineServerEffectMutator(
    type({
      id: "string",
      postId: "string",
      content: "unknown.any",
      repliesToId: "string?",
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

      yield* commentClientMutators.create.effect({
        args: { id, postId, content, repliesToId },
        ctx: { memberId, userId, orgId },
      });

      const post = yield* tx
        .run(
          postHavingTeamWithActiveTeamMemberWithActiveMemberIdAndUserId({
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
