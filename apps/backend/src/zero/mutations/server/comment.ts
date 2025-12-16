import { createNotification } from "@/worker/notifications/lib";
import { MeilisearchService } from "@/meilisearch";
import { start } from "workflow/api";
import { addCommentToMeilisearch } from "@workflows";
import { defineServerEffectMutator } from "../effect/server";
import { type } from "arktype";
import { Effect, Option } from "effect";
import { assertCuid } from "@/effects";
import { commentClientMutators } from "../client";
import { TransactionService } from "../effect/txnService";
import { PosthogService } from "@/posthog";
import { builder } from "../..";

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
    }),
    Effect.fn("comment.create.server")(function* ({ args: { id, postId, content }, ctx }) {
      const tx = yield* TransactionService;
      const posthog = yield* PosthogService;

      yield* assertCuid(id);

      yield* commentClientMutators.create.effect({ args: { id, postId, content }, ctx });

      const post = yield* tx
        .run(
          builder.teamMessageBoardPost
            .where("id", "=", postId)
            .whereExists("team", (q) =>
              q.whereExists("teamMembers", (q) =>
                q
                  .where("memberId", "=", ctx.memberId)
                  .where("disabled", "=", false)
                  .whereExists("member", (q) =>
                    q
                      .where("deactivated", "=", false)
                      .whereExists("user", (q) =>
                        q.where("firstName", "!=", "null").where("lastName", "!=", "null")
                      )
                  )
              )
            )
            .related("team")
            .one()
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* posthog.capture({
        distinctId: ctx.userId,
        event: "message_board_post_comment_created",
        groups: {
          company: ctx.orgId,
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
            actorId: ctx.memberId,
          });

          await start(addCommentToMeilisearch, [id]);
        },
        catch: () => new Error("Failed to create notification and add comment to MeiliSearch"),
      });
    })
  ),
};
