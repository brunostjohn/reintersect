import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { AnalyticsService, MeilisearchService, S3Service } from "@reintersect/effect/services";
import { assert, defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { teamClientMutators } from "@reintersect/zero/mutations";
import { Effect, Option, Schema } from "effect";
import emojiRegex from "emoji-regex";
import { scheduleActivation } from "@/marketing/scheduling";
import { teamDeleteSideEffects } from "@/mutations/server/team.utils";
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
      id: Cuid2Schema,
      teamMemberId: Cuid2Schema,
      slug: Schema.String,
      name: Schema.String,
      emoji: Schema.String,
      visibility: Schema.Union(
        Schema.Literal("public"),
        Schema.Literal("private"),
        Schema.Literal("connect"),
      ),
    }),
    Effect.fn("team.create.server")(function* ({
      args: { id, teamMemberId, slug: rawSlug, name, emoji, visibility },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const meilisearch = yield* MeilisearchService;
      const analytics = yield* AnalyticsService;
      const { getFile } = yield* S3Service;

      const slug = rawSlug.trim();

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
        args: { id, teamMemberId, slug, name, emoji, visibility },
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

      const session = analytics.sessionFromCtx(ctx, { circleId: createdTeam.id });

      yield* defer(
        session.capture("circle_created", {
          circle_id: createdTeam.id,
          circle_visibility: visibility,
          $set_once: { first_circle_created_at: new Date() },
        }),
      );

      yield* defer(
        session.groupIdentify("team", createdTeam.id, {
          name: createdTeam.name,
          organization_id: createdTeam.orgId,
          slug: createdTeam.slug,
          visibility: createdTeam.visibility,
        }),
      );

      yield* defer(scheduleActivation("createdCircle", ctx.userId));
    }),
  ),
  delete: defineServerEffectMutator(
    Schema.Struct({
      slug: Schema.String,
    }),
    Effect.fn("team.delete.server")(function* ({ args: { slug }, ctx }) {
      const tx = yield* TransactionService;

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

      yield* teamDeleteSideEffects({
        memberId: ctx.memberId,
        teamId: team.id,
        userId: ctx.userId,
        orgId: ctx.orgId,
      });
    }),
  ),
};
