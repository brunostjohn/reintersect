import { teamClientMutators } from "../client/team";
import emojiRegex from "emoji-regex";
import { defineServerEffectMutator } from "../effect/server";
import { type } from "arktype";
import { Effect, Option } from "effect";
import { assert, assertCuid } from "@/effectUtils";
import { InvalidArgumentException } from "../effect/errors";
import { TransactionService } from "../effect/txnService";
import { builder } from "../..";
import { S3Service, MeilisearchService, PosthogService } from "@/services";
import { deleteNotificationsByDeleteKey } from "@/worker/notifications/lib/utils";
import { InternalServerError } from "../effect/errors";

const isAlphanumeric = (str: string) => /^[a-zA-Z0-9_-]*$/.test(str);

const isEmoji = (str: string) => {
  const trimmed = str.trim();
  if (!trimmed) return false;

  const regex = emojiRegex();
  const matches = Array.from(trimmed.matchAll(regex)).map((m) => m[0]);

  return matches.length === 1 && matches[0] === trimmed;
};

export const teamServerMutators = {
  create: defineServerEffectMutator(
    type({
      id: "string",
      teamMemberId: "string",
      slug: "string",
      name: "string",
      emoji: "string",
    }),
    Effect.fn("team.create.server")(function* ({
      args: { id, teamMemberId, slug, name, emoji },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const meilisearch = yield* MeilisearchService;
      const posthog = yield* PosthogService;
      const { getFile } = yield* S3Service;

      yield* assertCuid(id);
      yield* assertCuid(teamMemberId);
      yield* assert(isAlphanumeric(slug), "Invalid slug").pipe(
        Effect.mapError(
          () => new InvalidArgumentException({ message: "Invalid slug", argumentName: "slug" })
        )
      );
      yield* assert(isEmoji(emoji), "Invalid emoji").pipe(
        Effect.mapError(
          () => new InvalidArgumentException({ message: "Invalid emoji", argumentName: "emoji" })
        )
      );

      yield* teamClientMutators.create.effect({
        args: { id, teamMemberId, slug, name, emoji },
        ctx,
      });

      const createdTeam = yield* tx
        .run(builder.team.where("slug", "=", slug).where("orgId", "=", ctx.orgId).one())
        .pipe(Effect.andThen(Option.fromNullable));

      const task = yield* meilisearch.circles.addDocument({
        id: createdTeam.id,
        name: createdTeam.name,
        emoji: createdTeam.emoji,
        slug: createdTeam.slug,
        orgId: createdTeam.orgId,
        image: yield* getFile({ key: createdTeam.image }),
      });

      yield* Effect.log(task, "Added team to MeiliSearch");

      yield* posthog.capture({
        distinctId: ctx.userId,
        event: "team_created",
        groups: {
          company: ctx.orgId,
          team: slug,
        },
      });
    })
  ),
  delete: defineServerEffectMutator(
    type({
      slug: "string",
    }),
    Effect.fn("team.delete.server")(function* ({ args: { slug }, ctx }) {
      const tx = yield* TransactionService;
      const meilisearch = yield* MeilisearchService;
      const posthog = yield* PosthogService;

      yield* teamClientMutators.delete.effect({ args: { slug }, ctx });

      const team = yield* tx
        .run(
          builder.team
            .whereExists("teamMembers", (q) =>
              q
                .where("memberId", "=", ctx.memberId)
                .where("disabled", "=", false)
                .where("role", "IN", ["Owner", "Admin"])
            )
            .where("slug", "=", slug)
            .one()
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* Effect.tryPromise({
        try: async () => await deleteNotificationsByDeleteKey(`team::${team.id}`),
        catch: (error) =>
          new InternalServerError({ message: "Failed to delete notifications", cause: error }),
      }).pipe(Effect.tapError((error) => Effect.logError(error, "Failed to delete notifications")));

      const task = yield* meilisearch.circles.deleteDocument(team.id);

      yield* Effect.log(task, "Deleted team from MeiliSearch");

      yield* posthog.capture({
        distinctId: ctx.userId,
        event: "team_deleted",
      });
    })
  ),
};
