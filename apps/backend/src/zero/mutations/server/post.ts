import { builder } from "../..";
import { createId } from "@paralleldrive/cuid2";
import { postClientMutators } from "../client";
import { JSONContent } from "@tiptap/core";
import { runJob } from "@/worker/jobs/lib";
import { Effect, Option } from "effect";
import { assertCuid } from "@/effectUtils";
import { defineServerEffectMutator } from "../effect/server";
import { type } from "arktype";
import { PosthogService, MeilisearchService } from "@/services";
import { TransactionService } from "../effect/txnService";
import { assertPostIdValid, slugifyPostTitle } from "@/postUtils";
import {
  activeTeamMemberHavingActiveMemberIdAndUserId,
  teamHavingActiveTeamMemberWithActiveMemberIdAndUserId,
} from "@/zero/utils";
import { deleteNotificationsByDeleteKey } from "@/worker/notifications/lib/utils";
import { InternalServerError } from "../effect/errors";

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
    Effect.fn("post.create.server")(function* ({
      args: { title, content, teamSlug, id },
      ctx: { memberId, userId, orgId },
    }) {
      const tx = yield* TransactionService;
      const posthog = yield* PosthogService;

      const postTitle = yield* slugifyPostTitle(title as JSONContent);

      yield* assertPostIdValid(id, postTitle);

      yield* postClientMutators.create.effect({
        args: { title, content, teamSlug, id },
        ctx: { memberId, userId, orgId },
      });

      const team = yield* tx
        .run(
          builder.team
            .whereExists(
              "teamMembers",
              activeTeamMemberHavingActiveMemberIdAndUserId({ memberId, userId, orgId })
            )
            .where("slug", "=", teamSlug)
            .one()
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const teamMember = yield* tx
        .run(
          activeTeamMemberHavingActiveMemberIdAndUserId({ memberId, userId, orgId })(
            builder.teamMember
          )
            .where("teamId", "=", team.id)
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
        distinctId: userId,
        event: "message_board_post_created",
        properties: {
          $set_once: { message_board_post_created: true },
        },
        groups: {
          company: orgId,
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
              userId: userId,
              orgId: orgId,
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
    Effect.fn("post.delete.server")(function* ({
      args: { postId, teamSlug },
      ctx: { memberId, userId, orgId },
    }) {
      const tx = yield* TransactionService;
      const posthog = yield* PosthogService;
      const meilisearch = yield* MeilisearchService;

      yield* tx
        .run(
          teamHavingActiveTeamMemberWithActiveMemberIdAndUserId({ memberId, userId, orgId })(
            builder.team
          )
            .where("slug", "=", teamSlug)
            .one()
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* postClientMutators.delete.effect({
        args: { postId, teamSlug },
        ctx: { memberId, userId, orgId },
      });

      yield* Effect.tryPromise({
        try: async () => await deleteNotificationsByDeleteKey(`post::${postId}`),
        catch: (error) =>
          new InternalServerError({ message: "Failed to delete notifications", cause: error }),
      }).pipe(Effect.tapError((error) => Effect.logError(error, "Failed to delete notifications")));

      const task = yield* meilisearch.posts.deleteDocument(postId);

      yield* Effect.log(task, "Deleted post from MeiliSearch");

      yield* posthog.capture({
        distinctId: userId,
        event: "message_board_post_deleted",
        groups: {
          company: orgId,
          team: teamSlug,
          postId,
        },
      });
    })
  ),
};
