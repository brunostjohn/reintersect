import { BackgroundJobs, CreateTeamDeleteKey } from "@reintersect/background-jobs";
import { TransactionService } from "@reintersect/effect/clientServices";
import { MeilisearchService, PosthogService, S3Service } from "@reintersect/effect/services";
import { assert, assertCuid } from "@reintersect/effect/utils";
import { Effect, Option, Schema } from "effect";
import emojiRegex from "emoji-regex";
import { teamClientMutators } from "@/mutations/client/team";
import { builder } from "@/zero/builder";
import { InvalidArgumentException } from "@/zero/effect/errors";
import { defineServerEffectMutator } from "@/zero/effect/server";

const isAlphanumeric = (str: string) => /^[a-zA-Z0-9_-]+$/.test(str);

const isEmoji = (str: string) => {
  const trimmed = str.trim();
  if (!trimmed) return false;

  const regex = emojiRegex();
  const matches = Array.from(trimmed.matchAll(regex)).map((m) => m[0]);

  return matches.length === 1 && matches[0] === trimmed;
};

export const teamServerMutators = {
  create: defineServerEffectMutator(
    Schema.Struct({
      id: Schema.String,
      teamMemberId: Schema.String,
      slug: Schema.String,
      name: Schema.String,
      emoji: Schema.String,
    }),
    Effect.fn("team.create.server")(function* ({
      args: { id, teamMemberId, slug: rawSlug, name, emoji },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const meilisearch = yield* MeilisearchService;
      const posthog = yield* PosthogService;
      const { getFile } = yield* S3Service;

      const slug = rawSlug.trim();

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
    Schema.Struct({
      slug: Schema.String,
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
                .where("role", "IN", ["owner", "admin"]),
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
