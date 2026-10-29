import {
  BackgroundJobs,
  invalidatePublicLinks,
  invalidateWorkspacePublicPages,
  revokeWorkspacePublicLinks,
} from "@reintersect/background-jobs";
import { TransactionService } from "@reintersect/effect/clientServices";
import { ModelProviderSchema } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { NoActionsOnYourselfException } from "@reintersect/zero/effect/errors";
import { hasName } from "@reintersect/zero/helpers";
import {
  CircleAgentModelArgsSchema,
  orgClientMutators,
  SetAgentChatAutoShareArgsSchema,
  SetPublicLinksEnabledArgsSchema,
  SetWorkspaceCallSettingArgsSchema,
} from "@reintersect/zero/mutations";
import { Array, Clock, Effect, Option, pipe, Schema } from "effect";
import { invalidateBetterAuthOrganizationCache } from "#billing/subscriptions";
import { publishStoryAccessChange } from "#collab/auth/publish";
import { DbError } from "#errors/index";
import { scheduleUserMembersSync } from "#meilisearchSync";
import { invalidateMeilisearchTokens } from "#meilisearchTokens";
import {
  requireWorkspaceModelAdmin,
  validateWorkspaceCircleAgentModel,
} from "#mutations/server/circleAgentModel";
import { defineServerEffectMutator } from "#zero/effect/server";

const NOTHING_REVOKED = { linkCount: 0, recapCount: 0 };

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
      const sharedLinks = yield* tx.run(
        builder.publicLink.where("createdById", "=", removedMemberId),
      );

      yield* orgClientMutators.removeMember.effect({
        args: { memberId: removedMemberId },
        ctx: { memberId, orgId, ...restCtx },
      });
      const revokedAt = yield* Clock.currentTimeMillis;

      yield* defer(
        invalidateMeilisearchTokens([removedMemberId]),
        invalidateBetterAuthOrganizationCache(removedMember.userId, orgId),
      );
      yield* defer(
        schedule("sync-organization-subscription-seats", {
          payload: { orgId },
        }),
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
        schedule("forget-removed-member-voice", {
          payload: { memberId: removedMemberId },
          idempotencyKey: `${removedMemberId}-${revokedAt}`,
          attempts: 3,
          backoff: { type: "exponential", delay: 1000 },
        }),
        scheduleUserMembersSync(removedMember.userId),
        invalidatePublicLinks({ links: sharedLinks }),
        session.capture("workspace_member_removed", {
          target_member_id: removedMemberId,
        }),
      );
      yield* defer(publishStoryAccessChange({ _tag: "member", memberId: removedMemberId }));
    }),
  ),
  setMemberRole: defineServerEffectMutator(
    Schema.Struct({
      memberId: Schema.String,
      role: Schema.String,
    }),
    Effect.fn("org.setMemberRole.server")(function* ({ args: { memberId, role }, ctx }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;

      const session = analytics.sessionFromCtx(ctx);

      const updatedMember = yield* tx
        .run(
          builder.member.where("id", "=", memberId).where("organizationId", "=", ctx.orgId).one(),
        )
        .pipe(
          Effect.andThen(Option.fromNullable),
          Effect.mapError(() => new DbError({ message: "Failed to get member" })),
        );

      yield* orgClientMutators.setMemberRole.effect({ args: { memberId, role }, ctx });

      yield* defer(
        invalidateBetterAuthOrganizationCache(updatedMember.userId, ctx.orgId),
        session.capture("workspace_member_role_updated", {
          role,
          target_member_id: memberId,
        }),
      );
    }),
  ),
  update: defineServerEffectMutator(
    Schema.Struct({
      name: Schema.String,
    }),
    Effect.fn("org.update.server")(function* ({ args, ctx }) {
      const tx = yield* TransactionService;

      const before = yield* tx.run(builder.organization.where("id", "=", ctx.orgId).one());

      yield* orgClientMutators.update.effect({ args, ctx });

      yield* invalidateWorkspacePublicPages(ctx.orgId).pipe(
        defer,
        Effect.when(() => before?.name !== args.name.trim()),
      );
    }),
  ),
  setCallSetting: defineServerEffectMutator(
    SetWorkspaceCallSettingArgsSchema,
    Effect.fn("org.setCallSetting.server")(function* ({ args: { setting, enabled }, ctx }) {
      const analytics = yield* AnalyticsService;

      const { changed } = yield* orgClientMutators.setCallSetting.effect({
        args: { setting, enabled },
        ctx,
      });

      const session = analytics.sessionFromCtx(ctx);

      yield* session.capture("workspace_calls_settings_changed", { setting, enabled }).pipe(
        defer,
        Effect.when(() => changed),
      );
    }),
  ),
  setAgentChatAutoShare: defineServerEffectMutator(
    SetAgentChatAutoShareArgsSchema,
    Effect.fn("org.setAgentChatAutoShare.server")(function* ({ args: { teamId }, ctx }) {
      const analytics = yield* AnalyticsService;

      const { changed } = yield* orgClientMutators.setAgentChatAutoShare.effect({
        args: { teamId },
        ctx,
      });

      const session = analytics.sessionFromCtx(ctx);

      yield* session
        .capture("workspace_agent_chat_auto_share_changed", {
          enabled: teamId !== null,
          target_circle_id: teamId,
        })
        .pipe(
          defer,
          Effect.when(() => changed),
        );
    }),
  ),
  setPublicLinksEnabled: defineServerEffectMutator(
    SetPublicLinksEnabledArgsSchema,
    Effect.fn("org.setPublicLinksEnabled.server")(function* ({ args: { enabled }, ctx }) {
      const analytics = yield* AnalyticsService;

      const { changed } = yield* orgClientMutators.setPublicLinksEnabled.effect({
        args: { enabled },
        ctx,
      });
      const sharedBefore = new Date(yield* Clock.currentTimeMillis);

      const session = analytics.sessionFromCtx(ctx);
      const revokeEarlierLinks = revokeWorkspacePublicLinks({
        organizationId: ctx.orgId,
        sharedBefore,
      });

      yield* Effect.if(enabled, {
        onTrue: () => Effect.as(revokeEarlierLinks, NOTHING_REVOKED),
        onFalse: () => revokeEarlierLinks,
      }).pipe(
        Effect.flatMap(({ linkCount, recapCount }) =>
          session.capture("workspace_public_links_changed", {
            enabled,
            revoked_link_count: linkCount,
            revoked_recap_count: recapCount,
          }),
        ),
        defer,
        Effect.when(() => changed),
      );
    }),
  ),
  setCircleAgentModel: defineServerEffectMutator(
    CircleAgentModelArgsSchema,
    Effect.fn("org.setCircleAgentModel.server")(function* ({
      args: { provider, modelId, reasoningEffort },
      ctx,
    }) {
      const analytics = yield* AnalyticsService;

      yield* requireWorkspaceModelAdmin(ctx);
      yield* validateWorkspaceCircleAgentModel({
        provider,
        modelId,
        reasoningEffort,
        userId: ctx.userId,
        organizationId: ctx.orgId,
      });
      yield* orgClientMutators.setCircleAgentModel.effect({
        args: { provider, modelId, reasoningEffort },
        ctx,
      });

      yield* defer(
        analytics.sessionFromCtx(ctx).capture("circle_agent_model_setting_changed", {
          scope: "workspace",
          setting: "model",
          provider,
          model_id: modelId,
          reasoning_effort: reasoningEffort,
          cleared: false,
        }),
      );
    }),
  ),
  clearCircleAgentModel: defineServerEffectMutator(
    Schema.Struct({ provider: ModelProviderSchema }),
    Effect.fn("org.clearCircleAgentModel.server")(function* ({ args: { provider }, ctx }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;

      const cleared = yield* tx
        .run(
          builder.circleAgentWorkspaceModel
            .where("organizationId", "=", ctx.orgId)
            .where("provider", "=", provider)
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      yield* orgClientMutators.clearCircleAgentModel.effect({ args: { provider }, ctx });

      yield* Option.match(cleared, {
        onNone: () => Effect.void,
        onSome: ({ modelId }) =>
          defer(
            analytics.sessionFromCtx(ctx).capture("circle_agent_model_setting_changed", {
              scope: "workspace",
              setting: "model",
              provider,
              model_id: modelId,
              reasoning_effort: null,
              cleared: true,
            }),
          ),
      });
    }),
  ),
  setCircleAgentProvider: defineServerEffectMutator(
    Schema.Struct({ provider: Schema.NullOr(ModelProviderSchema) }),
    Effect.fn("org.setCircleAgentProvider.server")(function* ({ args: { provider }, ctx }) {
      const analytics = yield* AnalyticsService;

      yield* orgClientMutators.setCircleAgentProvider.effect({ args: { provider }, ctx });

      yield* defer(
        analytics.sessionFromCtx(ctx).capture("circle_agent_model_setting_changed", {
          scope: "workspace",
          setting: "provider",
          provider,
          model_id: null,
          reasoning_effort: null,
          cleared: provider === null,
        }),
      );
    }),
  ),
};
