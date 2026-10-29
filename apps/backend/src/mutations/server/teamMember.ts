import type { StoryEvidenceRef } from "#mutations/server/stories/types";
import { invalidateTeamPublicLinks, Notifications } from "@reintersect/background-jobs";
import { TeamRole } from "@reintersect/database";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema, UlidSchema } from "@reintersect/effect/schema";
import { AnalyticsService, buildScopedKey, RedisClientService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { teamMemberClientMutators } from "@reintersect/zero/mutations";
import { Array, Effect, Option, pipe, Schema } from "effect";
import { publishStoryAccessChange } from "#collab/auth/publish";
import { scheduleActivation } from "#marketing/scheduling";
import { invalidateMeilisearchTokens } from "#meilisearchTokens";
import { clampCreatedAt } from "#mutations/server/createdAt";
import { schedulePushNotificationDismissals } from "#mutations/server/notifications";
import { deferBriefRefilter } from "#mutations/server/stories/briefRefilter";
import { circleEvidenceRefs } from "#mutations/server/stories/evidencePurge";
import { deferStoryRegate } from "#mutations/server/stories/regate";
import {
  hasConnectPeer,
  publicTeamCallIds,
  scheduleCircleAccessRevoked,
  teamDeleteSideEffects,
} from "#mutations/server/team.utils";
import { defineServerEffectMutator } from "#zero/effect/server";

export const teamMemberServerMutators = {
  add: defineServerEffectMutator(
    Schema.Struct({
      teamSlug: Schema.String,
      memberId: Schema.String,
      id: Cuid2Schema,
      createdAt: Schema.Int,
    }),
    Effect.fn("teamMember.add.server")(function* ({
      args: { teamSlug, memberId, id, createdAt: rawCreatedAt },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;
      const notify = yield* Notifications;
      const redis = yield* RedisClientService;

      yield* Effect.log(
        { teamSlug, memberId, id, addedBy: ctx.memberId, orgId: ctx.orgId },
        "Adding team member",
      );

      const createdAt = yield* clampCreatedAt(rawCreatedAt);

      yield* teamMemberClientMutators.add.effect({
        args: { teamSlug, memberId, id, createdAt },
        ctx,
      });

      const team = yield* tx
        .run(builder.team.where("slug", "=", teamSlug).where("orgId", "=", ctx.orgId).one())
        .pipe(Effect.map(Option.fromNullable));

      if (team.pipe(Option.isSome)) {
        const teamData = yield* team;
        const session = analytics.sessionFromCtx(ctx, { circleId: teamData.id });

        yield* invalidateMeilisearchTokens([memberId]);
        yield* redis.delete(`${buildScopedKey("reintersect::{featurebaseTokens}")}::${ctx.userId}`);

        yield* defer(
          notify("added-to-circle", {
            payload: {
              teamId: teamData.id,
              memberId,
            },
            actorId: ctx.memberId,
            idempotencyKey: id,
          }),
          session.capture("circle_member_added", {
            target_circle_id: teamData.id,
            role: "member",
            target_member_id: memberId,
          }),
          publishStoryAccessChange({ _tag: "member", memberId }),
        );
        yield* deferStoryRegate({
          organizationId: ctx.orgId,
          scope: { _tag: "circle", teamId: teamData.id },
        });

        const joiner = yield* tx
          .run(builder.member.where("id", "=", memberId).one())
          .pipe(Effect.map(Option.fromNullable));

        if (Option.isSome(joiner)) {
          yield* defer(scheduleActivation("joinedCircle", joiner.value.userId));
        }
      }
    }),
  ),
  batchAdd: defineServerEffectMutator(
    Schema.Struct({
      slug: Schema.String,
      members: Schema.Array(
        Schema.Struct({
          id: Cuid2Schema,
          memberId: Schema.String,
          role: Schema.Literal("admin", "member"),
        }),
      ),
      createdAt: Schema.Int,
    }),
    Effect.fn("teamMember.batchAdd.server")(function* ({
      args: { slug, members, createdAt: rawCreatedAt },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;
      const notify = yield* Notifications;

      yield* Effect.log(
        { slug, members, addedBy: ctx.memberId, orgId: ctx.orgId },
        "Batch adding team members",
      );

      const createdAt = yield* clampCreatedAt(rawCreatedAt);

      yield* teamMemberClientMutators.batchAdd.effect({ args: { slug, members, createdAt }, ctx });

      const team = yield* tx
        .run(builder.team.where("slug", "=", slug).where("orgId", "=", ctx.orgId).one())
        .pipe(Effect.map(Option.fromNullable));

      if (team.pipe(Option.isSome)) {
        const teamData = yield* team;
        const session = analytics.sessionFromCtx(ctx, { circleId: teamData.id });

        yield* invalidateMeilisearchTokens(Array.map(members, ({ memberId }) => memberId));

        for (const entry of members) {
          yield* defer(
            notify("added-to-circle", {
              payload: {
                teamId: teamData.id,
                memberId: entry.memberId,
              },
              actorId: ctx.memberId,
              idempotencyKey: `${teamData.id}-${entry.memberId}`,
            }),
            session.capture("circle_member_added", {
              target_circle_id: teamData.id,
              role: entry.role,
              target_member_id: entry.memberId,
            }),
            publishStoryAccessChange({ _tag: "member", memberId: entry.memberId }),
          );
        }

        yield* deferStoryRegate({
          organizationId: ctx.orgId,
          scope: { _tag: "circle", teamId: teamData.id },
        });

        const joiners = yield* tx.run(
          builder.member.where(
            "id",
            "IN",
            Array.map(members, (entry) => entry.memberId),
          ),
        );

        yield* defer(
          ...pipe(
            joiners,
            Array.map((joiner) => scheduleActivation("joinedCircle", joiner.userId)),
          ),
        );
      }
    }),
  ),
  markActivitySeen: defineServerEffectMutator(
    Schema.Struct({
      teamId: Schema.String,
      throughActivityId: UlidSchema,
    }),
    Effect.fn("teamMember.markActivitySeen.server")(function* ({ args, ctx }) {
      yield* teamMemberClientMutators.markActivitySeen.effect({ args, ctx });
    }),
  ),
  markAllActivityRead: defineServerEffectMutator(
    Schema.Struct({
      teamId: Schema.String,
    }),
    Effect.fn("teamMember.markAllActivityRead.server")(function* ({ args, ctx }) {
      const ids = yield* teamMemberClientMutators.markAllActivityRead.effect({ args, ctx });

      yield* schedulePushNotificationDismissals({ ids, userId: ctx.userId });
    }),
  ),
  remove: defineServerEffectMutator(
    Schema.Struct({
      teamSlug: Schema.String,
      memberId: Schema.String,
    }),
    Effect.fn("teamMember.remove.server")(function* ({ args: { teamSlug, memberId }, ctx }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;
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
        const session = analytics.sessionFromCtx(ctx, { circleId: teamData.id });

        yield* invalidateMeilisearchTokens([memberId]);
        yield* redis.delete(`${buildScopedKey("reintersect::{featurebaseTokens}")}::${ctx.userId}`);

        yield* scheduleCircleAccessRevoked({ teamId: teamData.id, memberId });
        yield* defer(
          session.capture("circle_member_removed", {
            target_circle_id: teamData.id,
            target_member_id: memberId,
          }),
          invalidateTeamPublicLinks({ teamId: teamData.id, createdById: memberId }),
        );
        yield* defer(publishStoryAccessChange({ _tag: "member", memberId }));
        yield* deferStoryRegate({
          organizationId: ctx.orgId,
          scope: { _tag: "circle", teamId: teamData.id },
        });
        yield* deferBriefRefilter({ organizationId: ctx.orgId, memberId }).pipe(
          Effect.when(() => teamData.visibility !== "public"),
        );
      }
    }),
  ),
  leave: defineServerEffectMutator(
    Schema.Struct({
      teamId: Schema.String,
    }),
    Effect.fn("teamMember.leave.server")(function* ({ args: { teamId }, ctx }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;
      const redis = yield* RedisClientService;

      yield* Effect.log(
        { teamId, memberId: ctx.memberId, orgId: ctx.orgId },
        "Member leaving team",
      );

      // Capture team data before the client mutator may delete it (owner as sole member)
      const teamBefore = yield* tx
        .run(builder.team.where("id", "=", teamId).one())
        .pipe(Effect.map(Option.fromNullable));
      const publicCallIds = yield* publicTeamCallIds(teamId);
      const publicLinks = yield* tx.run(builder.publicLink.where("teamId", "=", teamId));
      const connected = yield* hasConnectPeer(teamId);
      const storyRefs = yield* circleEvidenceRefs({ organizationId: ctx.orgId, teamId }).pipe(
        Effect.when(() => Option.exists(teamBefore, ({ visibility }) => visibility !== "public")),
        Effect.map(Option.getOrElse(() => Array.empty<StoryEvidenceRef>())),
      );

      yield* teamMemberClientMutators.leave.effect({ args: { teamId }, ctx });

      if (teamBefore.pipe(Option.isSome)) {
        const teamData = yield* teamBefore;
        const session = analytics.sessionFromCtx(ctx, { circleId: teamData.id });

        yield* defer(publishStoryAccessChange({ _tag: "member", memberId: ctx.memberId }));
        yield* deferStoryRegate({
          organizationId: ctx.orgId,
          scope: { _tag: "circle", teamId: teamData.id },
        });

        if (teamData.visibility === "public") {
          yield* defer(session.capture("circle_unjoined", { target_circle_id: teamData.id }));
          return;
        }

        yield* deferBriefRefilter({ organizationId: ctx.orgId, memberId: ctx.memberId });
        yield* invalidateMeilisearchTokens([ctx.memberId]);
        yield* redis.delete(`${buildScopedKey("reintersect::{featurebaseTokens}")}::${ctx.userId}`);

        // Check if the team was deleted (owner was sole member)
        const teamAfter = yield* tx
          .run(builder.team.where("id", "=", teamId).one())
          .pipe(Effect.map(Option.fromNullable));

        if (Option.isNone(teamAfter)) {
          yield* teamDeleteSideEffects({
            memberId: ctx.memberId,
            teamId: teamData.id,
            userId: ctx.userId,
            orgId: ctx.orgId,
            publicCallIds,
            publicLinks,
            connected,
            storyRefs,
          });
        } else {
          yield* scheduleCircleAccessRevoked({ teamId: teamData.id, memberId: ctx.memberId });
          yield* defer(
            session.capture("circle_member_left", {
              target_circle_id: teamData.id,
            }),
            invalidateTeamPublicLinks({ teamId: teamData.id, createdById: ctx.memberId }),
          );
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
      const analytics = yield* AnalyticsService;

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
        const teamData = yield* team;
        const session = analytics.sessionFromCtx(ctx, { circleId: teamData.id });

        yield* defer(
          session.capture("circle_member_role_updated", {
            target_circle_id: teamData.id,
            role,
            target_member_id: memberId,
          }),
        );
      }
    }),
  ),
};
