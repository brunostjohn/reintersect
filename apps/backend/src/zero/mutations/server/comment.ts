import { createNotification } from "@/worker/notifications/lib";
import { MeilisearchService } from "@/meilisearch";
import { defineServerEffectMutator } from "../effect/server";
import { type } from "arktype";
import { Effect, Option } from "effect";
import { assertCuid } from "@/effects";
import { commentClientMutators } from "../client";
import { TransactionService } from "../effect/txnService";
import { PosthogService } from "@/posthog";
import { builder } from "../..";
import { postHavingTeamWithActiveTeamMemberWithActiveMemberIdAndUserId } from "@/zero/utils";
import { InternalServerError } from "../effect/errors";
import { AddCommentToMeilisearchWorkflow } from "@/workflows/addCommentToMeilisearch";

export const commentServerMutators = {
  delete: defineServerEffectMutator(
    type({
      id: "string",
    }),
    Effect.fn("comment.delete.server")(function* ({ args: { id }, ctx }) {
      const meilisearch = yield* MeilisearchService;

      yield* commentClientMutators.delete.effect({ args: { id }, ctx });

      const task = yield* meilisearch.comments.deleteDocument(id);

      yield* Effect.log(task, "Deleted comment from MeiliSearch");
    })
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
            .one()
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

      yield* Effect.tryPromise({
        try: async () => {
          await createNotification("new-post-reply", {
            payload: {
              replyId: id,
            },
            idempotencyKey: id,
            actorId: memberId,
          });
        },
        catch: (e) =>
          new InternalServerError({
            message: "Failed to create notification and add comment to MeiliSearch",
            cause: e,
          }),
      });

      const _executionId = yield* AddCommentToMeilisearchWorkflow.execute(
        { commentId: id },
        {
          discard: true,
        }
      );
    })
  ),
};
