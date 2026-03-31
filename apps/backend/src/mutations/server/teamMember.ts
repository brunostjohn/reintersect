import {
  BackgroundJobs,
  CreateTeamMemberDeleteKey,
  Notifications,
} from "@reintersect/background-jobs";
import { TransactionService } from "@reintersect/effect/clientServices";
import { PosthogService, RedisClientService } from "@reintersect/effect/services";
import { assertCuid } from "@reintersect/effect/utils";
import { Effect, Option, Schema } from "effect";
import { teamMemberClientMutators } from "@/mutations/client/teamMember";
import { builder } from "@/zero/builder";
import { defineServerEffectMutator } from "@/zero/effect/server";

export const teamMemberServerMutators = {
  add: defineServerEffectMutator(
    Schema.Struct({
      teamSlug: Schema.String,
      memberId: Schema.String,
      id: Schema.String,
    }),
    Effect.fn("teamMember.add.server")(function* ({ args: { teamSlug, memberId, id }, ctx }) {
      const tx = yield* TransactionService;
      const posthog = yield* PosthogService;
      const notify = yield* Notifications;
      const redis = yield* RedisClientService;

      yield* Effect.log(
        { teamSlug, memberId, id, addedBy: ctx.memberId, orgId: ctx.orgId },
        "Adding team member",
      );

      yield* assertCuid(id);

      yield* teamMemberClientMutators.add.effect({ args: { teamSlug, memberId, id }, ctx });

      const team = yield* tx
        .run(builder.team.where("slug", "=", teamSlug).where("orgId", "=", ctx.orgId).one())
        .pipe(Effect.map(Option.fromNullable));

      if (team.pipe(Option.isSome)) {
        const teamData = yield* team;

        yield* redis.delete(`reintersect::{meilisearchTokens}::${memberId}`);
        yield* redis.delete(`reintersect::{featurebaseTokens}::${ctx.userId}`);

        yield* notify("added-to-circle", {
          payload: {
            teamId: teamData.id,
            memberId,
          },
          actorId: ctx.memberId,
          idempotencyKey: id,
        });

        yield* posthog.capture({
          distinctId: ctx.userId,
          event: "team_member_added",
          properties: {
            teamSlug,
            memberId,
            teamId: teamData.id,
          },
          groups: {
            company: ctx.orgId,
            team: teamSlug,
          },
        });
      }
    }),
  ),
  remove: defineServerEffectMutator(
    Schema.Struct({
      teamSlug: Schema.String,
      memberId: Schema.String,
    }),
    Effect.fn("teamMember.remove.server")(function* ({ args: { teamSlug, memberId }, ctx }) {
      const tx = yield* TransactionService;
      const posthog = yield* PosthogService;
      const schedule = yield* BackgroundJobs;
      const redis = yield* RedisClientService;

      yield* Effect.log(
        { teamSlug, memberId, removedBy: ctx.memberId, orgId: ctx.orgId },
        "Removing team member",
      );

      yield* assertCuid(memberId);

      yield* teamMemberClientMutators.remove.effect({ args: { teamSlug, memberId }, ctx });

      const team = yield* tx
        .run(builder.team.where("slug", "=", teamSlug).where("orgId", "=", ctx.orgId).one())
        .pipe(Effect.map(Option.fromNullable));

      if (team.pipe(Option.isSome)) {
        const teamData = yield* team;

        yield* redis.delete(`reintersect::{meilisearchTokens}::${memberId}`);
        yield* redis.delete(`reintersect::{featurebaseTokens}::${ctx.userId}`);

        yield* schedule("remove-notifications", {
          payload: { deleteKey: CreateTeamMemberDeleteKey(teamData.id, memberId) },
          idempotencyKey: `${teamData.id}-${memberId}`,
        });

        yield* posthog.capture({
          distinctId: ctx.userId,
          event: "team_member_removed",
          properties: {
            teamSlug,
            memberId,
            teamId: teamData.id,
          },
          groups: {
            company: ctx.orgId,
            team: teamSlug,
          },
        });
      }
    }),
  ),
  updateRole: defineServerEffectMutator(
    Schema.Struct({
      teamSlug: Schema.String,
      memberId: Schema.String,
      role: Schema.String,
    }),
    Effect.fn("teamMember.updateRole.server")(function* ({
      args: { teamSlug, memberId, role },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const posthog = yield* PosthogService;

      yield* Effect.log(
        { teamSlug, memberId, role, updatedBy: ctx.memberId, orgId: ctx.orgId },
        "Updating team member role",
      );

      yield* assertCuid(memberId);

      yield* teamMemberClientMutators.updateRole.effect({
        args: { teamSlug, memberId, role },
        ctx,
      });

      const team = yield* tx
        .run(builder.team.where("slug", "=", teamSlug).where("orgId", "=", ctx.orgId).one())
        .pipe(Effect.map(Option.fromNullable));

      if (team.pipe(Option.isSome)) {
        yield* posthog.capture({
          distinctId: ctx.userId,
          event: "team_member_role_updated",
          properties: {
            teamSlug,
            memberId,
            role,
            teamId: (yield* team)?.id,
          },
          groups: {
            company: ctx.orgId,
            team: teamSlug,
          },
        });
      }
    }),
  ),
};
