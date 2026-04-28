import {
  BackgroundJobs,
  CreateTeamMemberDeleteKey,
  Notifications,
} from "@reintersect/background-jobs";
import { TeamRole } from "@reintersect/database";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { PosthogService, RedisClientService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { Effect, Option, Schema } from "effect";
import { teamMemberClientMutators } from "@/mutations/client/teamMember";
import { teamDeleteSideEffects } from "@/mutations/server/team.utils";
import { builder } from "@/zero/builder";
import { defineServerEffectMutator } from "@/zero/effect/server";

export const teamMemberServerMutators = {
  add: defineServerEffectMutator(
    Schema.Struct({
      teamSlug: Schema.String,
      memberId: Schema.String,
      id: Cuid2Schema,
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

      yield* teamMemberClientMutators.add.effect({ args: { teamSlug, memberId, id }, ctx });

      const team = yield* tx
        .run(builder.team.where("slug", "=", teamSlug).where("orgId", "=", ctx.orgId).one())
        .pipe(Effect.map(Option.fromNullable));

      if (team.pipe(Option.isSome)) {
        const teamData = yield* team;

        yield* redis.delete(`reintersect::{meilisearchTokens}::${memberId}`);
        yield* redis.delete(`reintersect::{featurebaseTokens}::${ctx.userId}`);

        yield* defer(
          notify("added-to-circle", {
            payload: {
              teamId: teamData.id,
              memberId,
            },
            actorId: ctx.memberId,
            idempotencyKey: id,
          }),
        );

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
  batchAdd: defineServerEffectMutator(
    Schema.Struct({
      slug: Schema.String,
      members: Schema.Array(
        Schema.Struct({
          memberId: Schema.String,
          role: Schema.Literal("admin", "member"),
        }),
      ),
    }),
    Effect.fn("teamMember.batchAdd.server")(function* ({ args: { slug, members }, ctx }) {
      const tx = yield* TransactionService;
      const posthog = yield* PosthogService;
      const notify = yield* Notifications;
      const redis = yield* RedisClientService;

      yield* Effect.log(
        { slug, members, addedBy: ctx.memberId, orgId: ctx.orgId },
        "Batch adding team members",
      );

      yield* teamMemberClientMutators.batchAdd.effect({ args: { slug, members }, ctx });

      const team = yield* tx
        .run(builder.team.where("slug", "=", slug).where("orgId", "=", ctx.orgId).one())
        .pipe(Effect.map(Option.fromNullable));

      if (team.pipe(Option.isSome)) {
        const teamData = yield* team;

        for (const entry of members) {
          yield* redis.delete(`reintersect::{meilisearchTokens}::${entry.memberId}`);

          yield* defer(
            notify("added-to-circle", {
              payload: {
                teamId: teamData.id,
                memberId: entry.memberId,
              },
              actorId: ctx.memberId,
              idempotencyKey: `${teamData.id}-${entry.memberId}`,
            }),
          );

          yield* posthog.capture({
            distinctId: ctx.userId,
            event: "team_member_added",
            properties: {
              slug,
              memberId: entry.memberId,
              teamId: teamData.id,
            },
            groups: {
              company: ctx.orgId,
              team: slug,
            },
          });
        }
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

      yield* teamMemberClientMutators.remove.effect({ args: { teamSlug, memberId }, ctx });

      const team = yield* tx
        .run(builder.team.where("slug", "=", teamSlug).where("orgId", "=", ctx.orgId).one())
        .pipe(Effect.map(Option.fromNullable));

      if (team.pipe(Option.isSome)) {
        const teamData = yield* team;

        yield* redis.delete(`reintersect::{meilisearchTokens}::${memberId}`);
        yield* redis.delete(`reintersect::{featurebaseTokens}::${ctx.userId}`);

        yield* defer(
          schedule("remove-notifications", {
            payload: { deleteKey: CreateTeamMemberDeleteKey(teamData.id, memberId) },
            idempotencyKey: `${teamData.id}-${memberId}`,
          }),
        );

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
  leave: defineServerEffectMutator(
    Schema.Struct({
      teamId: Schema.String,
    }),
    Effect.fn("teamMember.leave.server")(function* ({ args: { teamId }, ctx }) {
      const tx = yield* TransactionService;
      const posthog = yield* PosthogService;
      const schedule = yield* BackgroundJobs;
      const redis = yield* RedisClientService;

      yield* Effect.log(
        { teamId, memberId: ctx.memberId, orgId: ctx.orgId },
        "Member leaving team",
      );

      // Capture team data before the client mutator may delete it (owner as sole member)
      const teamBefore = yield* tx
        .run(builder.team.where("id", "=", teamId).one())
        .pipe(Effect.map(Option.fromNullable));

      yield* teamMemberClientMutators.leave.effect({ args: { teamId }, ctx });

      if (teamBefore.pipe(Option.isSome)) {
        const teamData = yield* teamBefore;

        yield* redis.delete(`reintersect::{meilisearchTokens}::${ctx.memberId}`);
        yield* redis.delete(`reintersect::{featurebaseTokens}::${ctx.userId}`);

        // Check if the team was deleted (owner was sole member)
        const teamAfter = yield* tx
          .run(builder.team.where("id", "=", teamId).one())
          .pipe(Effect.map(Option.fromNullable));

        if (Option.isNone(teamAfter)) {
          yield* teamDeleteSideEffects({
            teamId: teamData.id,
            teamSlug: teamData.slug,
            userId: ctx.userId,
            orgId: ctx.orgId,
          });
        } else {
          yield* defer(
            schedule("remove-notifications", {
              payload: { deleteKey: CreateTeamMemberDeleteKey(teamData.id, ctx.memberId) },
              idempotencyKey: `${teamData.id}-${ctx.memberId}`,
            }),
          );

          yield* posthog.capture({
            distinctId: ctx.userId,
            event: "team_member_left",
            properties: {
              teamId,
              teamSlug: teamData.slug,
              memberId: ctx.memberId,
            },
            groups: {
              company: ctx.orgId,
              team: teamData.slug,
            },
          });
        }
      }
    }),
  ),
  updateRole: defineServerEffectMutator(
    Schema.Struct({
      teamSlug: Schema.String,
      memberId: Schema.String,
      role: Schema.Enums(TeamRole),
    }),
    Effect.fn("teamMember.updateRole.server")(function* ({
      args: { teamSlug, memberId, role },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const posthog = yield* PosthogService;

      yield* Effect.logInfo(
        { teamSlug, memberId, role, updatedBy: ctx.memberId, orgId: ctx.orgId },
        "Updating team member role",
      );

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
