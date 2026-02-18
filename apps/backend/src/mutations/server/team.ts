import { type } from "arktype";
import { Effect, Option } from "effect";
import emojiRegex from "emoji-regex";
import { assert, assertCuid } from "@/effectUtils";
import { teamClientMutators } from "@/mutations/client";
import { BackgroundJobs, MeilisearchService, PosthogService, S3Service } from "@/services";
import { CreateTeamDeleteKey } from "@/worker/notifications/utils";
import { builder } from "@/zero";
import { InvalidArgumentException } from "@/zero/effect/errors";
import { defineServerEffectMutator } from "@/zero/effect/server";
import { TransactionService } from "@/zero/effect/txnService";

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
          () => new InvalidArgumentException({ message: "Invalid slug", argumentName: "slug" }),
        ),
      );
      yield* assert(isEmoji(emoji), "Invalid emoji").pipe(
        Effect.mapError(
          () => new InvalidArgumentException({ message: "Invalid emoji", argumentName: "emoji" }),
        ),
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
        image: createdTeam.image ? yield* getFile({ key: createdTeam.image }) : undefined,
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
    }),
  ),
  delete: defineServerEffectMutator(
    type({
      slug: "string",
    }),
    Effect.fn("team.delete.server")(function* ({ args: { slug }, ctx }) {
      const tx = yield* TransactionService;
      const meilisearch = yield* MeilisearchService;
      const posthog = yield* PosthogService;
      const schedule = yield* BackgroundJobs;

      yield* Effect.annotateCurrentSpan({ slug });

      const team = yield* tx
        .run(
          builder.team
            .whereExists("teamMembers", (q) =>
              q
                .where("memberId", "=", ctx.memberId)
                .where("disabled", "=", false)
                .where("role", "IN", ["Owner", "Admin"]),
            )
            .where("slug", "=", slug)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* teamClientMutators.delete.effect({ args: { slug }, ctx });

      yield* schedule("remove-notifications", {
        payload: { deleteKey: CreateTeamDeleteKey(team.id) },
        idempotencyKey: team.id,
      });

      const task = yield* meilisearch.circles.deleteDocument(team.id);

      yield* Effect.log(task, "Deleted team from MeiliSearch");

      yield* posthog.capture({
        distinctId: ctx.userId,
        event: "team_deleted",
      });
    }),
  ),
};
