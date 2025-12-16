import { builder } from "../..";
import { createId } from "@paralleldrive/cuid2";
import { postClientMutators } from "../client";
import { JSONContent } from "@tiptap/core";
import { runJob } from "@/worker/jobs/lib";
import { Effect, Option } from "effect";
import { assertCuid } from "@/effects";
import { defineServerEffectMutator } from "../effect/server";
import { type } from "arktype";
import { PosthogService } from "@/posthog";
import { TransactionService } from "../effect/txnService";
import { MeilisearchService } from "@/meilisearch";
import { assertPostIdValid, slugifyPostTitle } from "@/postUtils";

export const postServerMutators = {
  subscribeComments: defineServerEffectMutator(
    type({
      postId: "string",
      id: "string",
      receiveNotifications: "boolean",
    }),
    Effect.fn("post.subscribeComments.server")(function* ({ args: { id, ...restArgs }, ctx }) {
      yield* assertCuid(id);
      yield* postClientMutators.subscribeComments.effect({ args: { id, ...restArgs }, ctx });
    })
  ),
  create: defineServerEffectMutator(
    type({
      title: "unknown.any",
      content: "unknown.any",
      teamSlug: "string",
      id: "string",
    }),
    Effect.fn("post.create.server")(function* ({ args: { title, content, teamSlug, id }, ctx }) {
      const tx = yield* TransactionService;
      const posthog = yield* PosthogService;

      const postTitle = yield* slugifyPostTitle(title as JSONContent);

      yield* assertPostIdValid(id, postTitle);

      yield* postClientMutators.create.effect({ args: { title, content, teamSlug, id }, ctx });

      const team = yield* tx
        .run(
          builder.team
            .whereExists("teamMembers", (q) =>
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
            .where("slug", "=", teamSlug)
            .one()
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const teamMember = yield* tx
        .run(
          builder.teamMember
            .where("teamId", "=", team.id)
            .where("memberId", "=", ctx.memberId)
            .one()
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.teamMessageBoardPostSubscriber.insert({
        id: createId(),
        postId: id,
        teamMemberId: teamMember.id,
        receiveNotifications: true,
      });

      yield* posthog.capture({
        distinctId: ctx.userId,
        event: "message_board_post_created",
        properties: {
          $set_once: { message_board_post_created: true },
        },
        groups: {
          company: ctx.orgId,
          team: teamSlug,
          postId: id,
        },
      });

      yield* Effect.tryPromise({
        try: async () =>
          await runJob("create-ai-summary-and-notify", {
            idempotencyKey: id,
            payload: {
              teamId: team.id,
              postId: id,
              userId: ctx.userId,
              orgId: ctx.orgId,
            },
          }),
        catch: () => new Error("Failed to create AI summary and notify"),
      });
    })
  ),
  delete: defineServerEffectMutator(
    type({
      postId: "string",
      teamSlug: "string",
    }),
    Effect.fn("post.delete.server")(function* ({ args: { postId, teamSlug }, ctx }) {
      const tx = yield* TransactionService;
      const posthog = yield* PosthogService;
      const meilisearch = yield* MeilisearchService;

      yield* tx
        .run(
          builder.team
            .whereExists("teamMembers", (q) =>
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
            .where("slug", "=", teamSlug)
            .one()
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* assertCuid(postId);
      yield* postClientMutators.delete.effect({ args: { postId, teamSlug }, ctx });

      const task = yield* meilisearch.posts.deleteDocument(postId);

      yield* Effect.log(task, "Deleted post from MeiliSearch");

      yield* posthog.capture({
        distinctId: ctx.userId,
        event: "message_board_post_deleted",
        groups: {
          company: ctx.orgId,
          team: teamSlug,
          postId,
        },
      });
    })
  ),
};
