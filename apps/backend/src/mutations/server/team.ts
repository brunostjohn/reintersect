import { invalidateTeamPublicLinks } from "@reintersect/background-jobs";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { assert, defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import {
  CircleDescriptionSchema,
  findLockedAccessibleTeamById,
  findLockedAccessibleTeamBySlug,
  teamClientMutators,
} from "@reintersect/zero/mutations";
import { Array, Effect, Option, pipe, Schema } from "effect";
import emojiRegex from "emoji-regex";
import { scheduleActivation } from "#marketing/scheduling";
import { scheduleCircleSync } from "#meilisearchSync";
import { invalidateMeilisearchTokens } from "#meilisearchTokens";
import { clampCreatedAt } from "#mutations/server/createdAt";
import {
  publicTeamCallIds,
  scheduleCircleAccessRevoked,
  teamDeleteSideEffects,
} from "#mutations/server/team.utils";
import { defineServerEffectMutator } from "#zero/effect/server";

const isAlphanumeric = (str: string) => /^[a-zA-Z0-9_-]+$/.test(str);

export const isEmoji = (str: string) => {
  const trimmed = str.trim();
  if (!trimmed) return false;

  const regex = emojiRegex();
  const matches = Array.map(Array.fromIterable(trimmed.matchAll(regex)), (match) => match[0]);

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
      visibility: Schema.Literal("public", "private"),
      external: Schema.optional(Schema.Boolean),
      createdAt: Schema.Int,
    }),
    Effect.fn("team.create.server")(function* ({
      args: {
        id,
        teamMemberId,
        slug: rawSlug,
        name,
        emoji,
        visibility,
        external = false,
        createdAt: rawCreatedAt,
      },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;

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

      const createdAt = yield* clampCreatedAt(rawCreatedAt);

      yield* teamClientMutators.create.effect({
        args: { id, teamMemberId, slug, name, emoji, visibility, external, createdAt },
        ctx,
      });

      const createdTeam = yield* tx
        .run(builder.team.where("slug", "=", slug).where("orgId", "=", ctx.orgId).one())
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx
        .run(builder.teamMember.where("teamId", "=", createdTeam.id).where("disabled", "=", false))
        .pipe(
          Effect.map(Array.map(({ memberId }) => memberId)),
          Effect.flatMap(invalidateMeilisearchTokens),
          Effect.when(() => visibility === "public"),
        );

      const session = analytics.sessionFromCtx(ctx, { circleId: createdTeam.id });

      yield* defer(
        scheduleCircleSync(createdTeam.id),
        session.capture("circle_created", {
          target_circle_id: createdTeam.id,
          circle_visibility: visibility,
          circle_external: external,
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
  transitionToPrivate: defineServerEffectMutator(
    Schema.Struct({ id: Cuid2Schema }),
    Effect.fn("team.transitionToPrivate.server")(function* ({ args: { id }, ctx }) {
      const tx = yield* TransactionService;

      yield* findLockedAccessibleTeamById({ teamId: id, ctx, access: "admin" });

      const affectedMembers = yield* tx.run(
        builder.teamMember
          .where("teamId", "=", id)
          .where("disabled", "=", false)
          .where("role", "NOT IN", ["owner", "admin"]),
      );

      yield* teamClientMutators.transitionToPrivate.effect({ args: { id }, ctx });
      yield* invalidateMeilisearchTokens(Array.map(affectedMembers, ({ memberId }) => memberId));
      yield* scheduleCircleAccessRevoked(
        pipe(
          affectedMembers,
          Array.map(({ memberId }) => ({ teamId: id, memberId })),
        ),
      );
      yield* defer(invalidateTeamPublicLinks({ teamId: id }));
    }),
  ),
  transitionToPublic: defineServerEffectMutator(
    Schema.Struct({ id: Cuid2Schema, createdAt: Schema.Int }),
    Effect.fn("team.transitionToPublic.server")(function* ({
      args: { id, createdAt: rawCreatedAt },
      ctx,
    }) {
      const tx = yield* TransactionService;

      const createdAt = yield* clampCreatedAt(rawCreatedAt);

      yield* teamClientMutators.transitionToPublic.effect({ args: { id, createdAt }, ctx });

      const affectedMembers = yield* tx.run(
        builder.teamMember.where("teamId", "=", id).where("disabled", "=", false),
      );

      yield* invalidateMeilisearchTokens(Array.map(affectedMembers, ({ memberId }) => memberId));
    }),
  ),
  updateDescription: defineServerEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      description: CircleDescriptionSchema,
    }),
    Effect.fn("team.updateDescription.server")(function* ({ args: { id, description }, ctx }) {
      yield* teamClientMutators.updateDescription.effect({ args: { id, description }, ctx });
      yield* defer(scheduleCircleSync(id));
    }),
  ),
  delete: defineServerEffectMutator(
    Schema.Struct({
      slug: Schema.String,
    }),
    Effect.fn("team.delete.server")(function* ({ args: { slug }, ctx }) {
      const tx = yield* TransactionService;

      yield* Effect.annotateCurrentSpan({ slug });

      const team = yield* findLockedAccessibleTeamBySlug({
        teamSlug: slug,
        ctx,
        access: "admin",
      });

      const affectedMembers = yield* tx.run(
        builder.teamMember.where("teamId", "=", team.id).where("disabled", "=", false),
      );
      const publicCallIds = yield* publicTeamCallIds(team.id);
      const publicLinks = yield* tx.run(builder.publicLink.where("teamId", "=", team.id));

      yield* teamClientMutators.delete.effect({ args: { slug }, ctx });
      yield* invalidateMeilisearchTokens(Array.map(affectedMembers, ({ memberId }) => memberId));

      yield* teamDeleteSideEffects({
        memberId: ctx.memberId,
        teamId: team.id,
        userId: ctx.userId,
        orgId: ctx.orgId,
        publicCallIds,
        publicLinks,
      });
    }),
  ),
};
