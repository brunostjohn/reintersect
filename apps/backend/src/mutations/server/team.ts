import { invalidateTeamPublicLinks } from "@reintersect/background-jobs";
import { TransactionService } from "@reintersect/effect/clientServices";
import {
  Cuid2Schema,
  effectiveCircleAgentLevel,
  SettableCircleJoinPolicySchema,
  TeamKindSchema,
} from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { assert, defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { CircleSlugSuffixesSchema } from "@reintersect/zero/helpers";
import {
  CircleDescriptionSchema,
  findLockedAccessibleTeamById,
  findLockedAccessibleTeamBySlug,
  SetCircleAgentLevelArgsSchema,
  SetCircleKindArgsSchema,
  teamClientMutators,
  UpdateCircleEmojiArgsSchema,
} from "@reintersect/zero/mutations";
import { Array, Effect, Option, pipe, Schema } from "effect";
import emojiRegex from "emoji-regex";
import { scheduleSourceMemoryNarrowing } from "#agentMemorySync";
import { requireCircleChatFlag } from "#circleChat/availability";
import { publishStoryAccessChange } from "#collab/auth/publish";
import { scheduleActivation } from "#marketing/scheduling";
import { scheduleCircleSync } from "#meilisearchSync";
import { invalidateMeilisearchTokens } from "#meilisearchTokens";
import { clampCreatedAt } from "#mutations/server/createdAt";
import { circleEvidenceRefs } from "#mutations/server/stories/evidencePurge";
import { deferStoryRegate } from "#mutations/server/stories/regate";
import {
  hasConnectPeer,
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
      slugSuffixes: Schema.optional(CircleSlugSuffixesSchema),
      kind: Schema.optional(TeamKindSchema),
      createdAt: Schema.Int,
    }),
    Effect.fn("team.create.server")(function* ({
      args: {
        id,
        teamMemberId,
        slug: rawSlug,
        slugSuffixes,
        name,
        emoji,
        visibility,
        external = false,
        kind = "chat",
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
      yield* assert(!external || kind === "chat", "Invalid kind").pipe(
        Effect.mapError(
          () =>
            new InvalidArgumentException({
              message: "External circles are always chat circles",
              argumentName: "kind",
            }),
        ),
      );
      yield* requireCircleChatFlag({ teamId: id, ctx }).pipe(Effect.when(() => kind !== "chat"));

      const createdAt = yield* clampCreatedAt(rawCreatedAt);

      yield* teamClientMutators.create.effect({
        args: {
          id,
          teamMemberId,
          slug,
          slugSuffixes,
          name,
          emoji,
          visibility,
          external,
          kind,
          createdAt,
        },
        ctx,
      });

      const createdTeam = yield* tx
        .run(builder.team.where("id", "=", id).where("orgId", "=", ctx.orgId).one())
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
          circle_kind: kind,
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
      yield* defer(
        invalidateTeamPublicLinks({ teamId: id }),
        scheduleSourceMemoryNarrowing({ organizationId: ctx.orgId, source: "circle", id }),
      );
      yield* defer(publishStoryAccessChange({ _tag: "team", teamId: id }));
      yield* deferStoryRegate({ organizationId: ctx.orgId, scope: { _tag: "circle", teamId: id } });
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
      yield* defer(publishStoryAccessChange({ _tag: "team", teamId: id }));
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
  updateEmoji: defineServerEffectMutator(
    UpdateCircleEmojiArgsSchema,
    Effect.fn("team.updateEmoji.server")(function* ({ args: { id, emoji }, ctx }) {
      const analytics = yield* AnalyticsService;

      yield* assert(isEmoji(emoji), "Invalid emoji").pipe(
        Effect.mapError(
          () => new InvalidArgumentException({ message: "Invalid emoji", argumentName: "emoji" }),
        ),
      );

      const { previousEmoji } = yield* teamClientMutators.updateEmoji.effect({
        args: { id, emoji },
        ctx,
      });
      const changed = previousEmoji !== emoji;
      const session = analytics.sessionFromCtx(ctx, { circleId: id });

      yield* defer(scheduleCircleSync(id)).pipe(Effect.when(() => changed));
      yield* session.capture("circle_emoji_changed", { target_circle_id: id }).pipe(
        defer,
        Effect.when(() => changed),
      );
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
      const connected = yield* hasConnectPeer(team.id);
      const storyRefs = yield* circleEvidenceRefs({ organizationId: ctx.orgId, teamId: team.id });

      yield* teamClientMutators.delete.effect({ args: { slug }, ctx });
      yield* invalidateMeilisearchTokens(Array.map(affectedMembers, ({ memberId }) => memberId));

      yield* teamDeleteSideEffects({
        memberId: ctx.memberId,
        teamId: team.id,
        userId: ctx.userId,
        orgId: ctx.orgId,
        publicCallIds,
        publicLinks,
        connected,
        storyRefs,
      });
      yield* defer(publishStoryAccessChange({ _tag: "team", teamId: team.id }));
    }),
  ),
  setJoinPolicy: defineServerEffectMutator(
    Schema.Struct({ teamId: Cuid2Schema, joinPolicy: SettableCircleJoinPolicySchema }),
    Effect.fn("team.setJoinPolicy.server")(function* ({ args: { teamId, joinPolicy }, ctx }) {
      const analytics = yield* AnalyticsService;

      const { previousPolicy } = yield* teamClientMutators.setJoinPolicy.effect({
        args: { teamId, joinPolicy },
        ctx,
      });
      const session = analytics.sessionFromCtx(ctx, { circleId: teamId });

      yield* session
        .capture("circle_join_policy_changed", {
          from_policy: previousPolicy,
          to_policy: joinPolicy,
        })
        .pipe(
          defer,
          Effect.when(() => previousPolicy !== joinPolicy),
        );
    }),
  ),
  setKind: defineServerEffectMutator(
    SetCircleKindArgsSchema,
    Effect.fn("team.setKind.server")(function* ({ args: { teamId, kind }, ctx }) {
      const analytics = yield* AnalyticsService;

      yield* requireCircleChatFlag({ teamId, ctx });

      const { previousKind } = yield* teamClientMutators.setKind.effect({
        args: { teamId, kind },
        ctx,
      });
      const session = analytics.sessionFromCtx(ctx, { circleId: teamId });

      yield* session
        .capture("circle_kind_changed", { from_kind: previousKind, to_kind: kind, via: "settings" })
        .pipe(
          defer,
          Effect.when(() => previousKind !== kind),
        );
      yield* deferStoryRegate({
        organizationId: ctx.orgId,
        scope: { _tag: "circle", teamId },
      }).pipe(Effect.when(() => previousKind !== kind));
    }),
  ),
  setCircleAgentLevel: defineServerEffectMutator(
    SetCircleAgentLevelArgsSchema,
    Effect.fn("team.setCircleAgentLevel.server")(function* ({ args: { teamId, level }, ctx }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;

      const { previousLevel } = yield* teamClientMutators.setCircleAgentLevel.effect({
        args: { teamId, level },
        ctx,
      });
      const team = yield* tx
        .run(builder.team.where("id", "=", teamId).one())
        .pipe(Effect.andThen(Option.fromNullable));
      const session = analytics.sessionFromCtx(ctx, { circleId: teamId });

      yield* session
        .capture("circle_agent_level_changed", {
          level: effectiveCircleAgentLevel({
            stored: level,
            visibility: team.visibility,
            external: false,
            connected: false,
          }),
          previous_level: previousLevel,
        })
        .pipe(
          defer,
          Effect.when(() => previousLevel !== level),
        );
    }),
  ),
};
