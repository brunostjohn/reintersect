import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { TransactionService } from "@reintersect/effect/clientServices";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { NoActionsOnYourselfException } from "@reintersect/zero/effect/errors";
import { hasName } from "@reintersect/zero/helpers";
import { orgClientMutators } from "@reintersect/zero/mutations";
import { Array, Clock, Effect, Option, pipe, Schema } from "effect";
import { invalidateBetterAuthOrganizationCache } from "#billing/subscriptions";
import { DbError } from "#errors/index";
import { scheduleUserMembersSync } from "#meilisearchSync";
import { invalidateMeilisearchTokens } from "#meilisearchTokens";
import { defineServerEffectMutator } from "#zero/effect/server";

export const orgServerMutators = {
  removeMember: defineServerEffectMutator(
    Schema.Struct({
      memberId: Schema.String,
    }),
    Effect.fn("org.removeMember.server")(function* ({
      args: { memberId: removedMemberId },
      ctx: { memberId, orgId, ...restCtx },
    }) {
      const analytics = yield* AnalyticsService;
      const tx = yield* TransactionService;
      const schedule = yield* BackgroundJobs;

      const session = analytics.sessionFromCtx({ memberId, orgId, ...restCtx });

      if (removedMemberId === memberId) {
        return yield* new NoActionsOnYourselfException({ message: "Cannot remove yourself" });
      }

      yield* tx
        .run(
          builder.organization
            .where("id", "=", orgId)
            .whereExists("members", (q) =>
              q
                .where("id", "=", memberId)
                .where("deactivated", "=", false)
                .where(({ or, cmp }) => or(cmp("role", "owner"), cmp("role", "admin")))
                .whereExists("user", hasName)
                .where("id", "!=", removedMemberId),
            )
            .whereExists("members", (q) =>
              q
                .where("id", "=", removedMemberId)
                .where("deactivated", "=", false)
                .whereExists("user", hasName),
            )
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const removedMember = yield* tx
        .run(
          builder.member
            .where("id", "=", removedMemberId)
            .where("organizationId", "=", orgId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));
      const ownedTeams = yield* tx.run(
        builder.team
          .where("orgId", "=", orgId)
          .whereExists("teamMembers", (query) =>
            query
              .where("memberId", "=", removedMemberId)
              .where("disabled", "=", false)
              .where("role", "=", "owner"),
          ),
      );
      const ownedTeamIds = pipe(
        ownedTeams,
        Array.map(({ id }) => id),
      );

      yield* orgClientMutators.removeMember.effect({
        args: { memberId: removedMemberId },
        ctx: { memberId, orgId, ...restCtx },
      });
      const revokedAt = yield* Clock.currentTimeMillis;

      yield* invalidateBetterAuthOrganizationCache(removedMember.userId, orgId);
      yield* invalidateMeilisearchTokens([removedMemberId]);
      yield* schedule("sync-organization-subscription-seats", {
        payload: { orgId },
      });

      yield* defer(
        schedule("reconcile-deactivated-member-ownership", {
          payload: { memberId: removedMemberId, orgId, teamIds: ownedTeamIds },
          idempotencyKey: `${removedMemberId}-${revokedAt}`,
          attempts: 3,
          backoff: { type: "exponential", delay: 1000 },
        }),
        schedule("remove-workspace-member-notifications", {
          payload: { memberId: removedMemberId, revokedAt },
          idempotencyKey: `${removedMemberId}-${revokedAt}`,
        }),
        scheduleUserMembersSync(removedMember.userId),
        session.capture("workspace_member_removed", {
          target_member_id: removedMemberId,
        }),
      );
    }),
  ),
  setMemberRole: defineServerEffectMutator(
    Schema.Struct({
      memberId: Schema.String,
      role: Schema.String,
    }),
    Effect.fn("org.setMemberRole.server")(function* ({ args: { memberId, role }, ctx }) {
      const db = yield* PrismaService;
      const analytics = yield* AnalyticsService;

      const session = analytics.sessionFromCtx(ctx);

      const updatedMember = yield* db.member
        .findUnique({ where: { id: memberId }, select: { userId: true } })
        .pipe(
          Effect.andThen(Option.fromNullable),
          Effect.mapError(() => new DbError({ message: "Failed to get member" })),
        );

      yield* orgClientMutators.setMemberRole.effect({ args: { memberId, role }, ctx });

      yield* invalidateBetterAuthOrganizationCache(updatedMember.userId, ctx.orgId);

      yield* defer(
        session.capture("workspace_member_role_updated", {
          role,
          target_member_id: memberId,
        }),
      );
    }),
  ),
};
