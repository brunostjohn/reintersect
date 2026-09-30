import { invalidateUserPublicPages } from "@reintersect/background-jobs";
import { TransactionService } from "@reintersect/effect/clientServices";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import {
  CircleAgentModelArgsSchema,
  lockMemberRow,
  memberClientMutators,
  SetupItemSlugSchema,
  TimeZoneSchema,
} from "@reintersect/zero/mutations";
import { Clock, Effect, Option, Schema } from "effect";
import { scheduleUserMembersSync } from "#meilisearchSync";
import { validateCircleAgentModel } from "#mutations/server/circleAgentModel";
import { defineServerEffectMutator } from "#zero/effect/server";

export const memberServerMutators = {
  setTimeZone: defineServerEffectMutator(
    Schema.Struct({ timeZone: TimeZoneSchema }),
    Effect.fn("member.setTimeZone.server")(function* ({ args, ctx }) {
      yield* memberClientMutators.setTimeZone.effect({ args, ctx });
    }),
  ),
  setAgentInitiationsEnabled: defineServerEffectMutator(
    Schema.Struct({ enabled: Schema.Boolean }),
    Effect.fn("member.setAgentInitiationsEnabled.server")(function* ({ args: { enabled }, ctx }) {
      const analytics = yield* AnalyticsService;

      yield* memberClientMutators.setAgentInitiationsEnabled.effect({ args: { enabled }, ctx });
      yield* defer(analytics.sessionFromCtx(ctx).capture("agent_initiations_toggled", { enabled }));
    }),
  ),
  setCircleAgentModel: defineServerEffectMutator(
    CircleAgentModelArgsSchema,
    Effect.fn("member.setCircleAgentModel.server")(function* ({
      args: { provider, modelId, reasoningEffort },
      ctx,
    }) {
      const analytics = yield* AnalyticsService;

      yield* validateCircleAgentModel({ provider, modelId, reasoningEffort, userId: ctx.userId });
      yield* memberClientMutators.setCircleAgentModel.effect({
        args: { provider, modelId, reasoningEffort },
        ctx,
      });

      yield* defer(
        analytics.sessionFromCtx(ctx).capture("circle_agent_model_setting_changed", {
          scope: "member",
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
    Schema.Struct({}),
    Effect.fn("member.clearCircleAgentModel.server")(function* ({ args, ctx }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;

      const cleared = yield* tx
        .run(builder.circleAgentMemberModel.where("memberId", "=", ctx.memberId).one())
        .pipe(Effect.map(Option.fromNullable));

      yield* memberClientMutators.clearCircleAgentModel.effect({ args, ctx });

      yield* Option.match(cleared, {
        onNone: () => Effect.void,
        onSome: ({ provider, modelId }) =>
          defer(
            analytics.sessionFromCtx(ctx).capture("circle_agent_model_setting_changed", {
              scope: "member",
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
  updateProfile: defineServerEffectMutator(
    Schema.Struct({
      firstName: Schema.optional(Schema.String),
      lastName: Schema.optional(Schema.String),
      subtitle: Schema.optional(Schema.String),
    }),
    Effect.fn("member.updateProfile.server")(function* ({
      args: { firstName, lastName, subtitle },
      ctx,
    }) {
      const tx = yield* TransactionService;

      yield* tx
        .run(
          builder.member
            .where("id", "=", ctx.memberId)
            .where("userId", "=", ctx.userId)
            .where("organizationId", "=", ctx.orgId)
            .where("deactivated", "=", false)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      // Trim input values
      const trimmedFirstName = firstName?.trim();
      const trimmedLastName = lastName?.trim();
      const trimmedSubtitle = subtitle?.trim();

      yield* memberClientMutators.updateProfile.effect({
        args: {
          firstName: trimmedFirstName,
          lastName: trimmedLastName,
          subtitle: trimmedSubtitle,
        },
        ctx,
      });

      yield* scheduleUserMembersSync(ctx.userId).pipe(defer);
      yield* invalidateUserPublicPages(ctx.userId).pipe(
        defer,
        Effect.when(() => trimmedFirstName !== undefined || trimmedLastName !== undefined),
      );
    }),
  ),
  dismissSetupChecklist: defineServerEffectMutator(
    Schema.Struct({
      dismissedAt: Schema.Int,
    }),
    Effect.fn("member.dismissSetupChecklist.server")(function* ({ args: { dismissedAt }, ctx }) {
      const now = yield* Clock.currentTimeMillis;

      yield* memberClientMutators.dismissSetupChecklist.effect({
        args: { dismissedAt: Math.min(dismissedAt, now) },
        ctx,
      });
    }),
  ),
  completeSetupChecklist: defineServerEffectMutator(
    Schema.Struct({ completedAt: Schema.Int, skippedItems: Schema.Array(SetupItemSlugSchema) }),
    Effect.fn("member.completeSetupChecklist.server")(function* ({
      args: { completedAt, skippedItems },
      ctx,
    }) {
      const analytics = yield* AnalyticsService;
      const now = yield* Clock.currentTimeMillis;

      yield* lockMemberRow(ctx.memberId);
      const completed = yield* memberClientMutators.completeSetupChecklist.effect({
        args: { completedAt: Math.min(completedAt, now), skippedItems },
        ctx,
      });
      if (completed === undefined) return;

      yield* defer(
        analytics.sessionFromCtx(ctx).capture("setup_checklist_completed", {
          flow: completed.role === "owner" ? "owner" : "joiner",
          skipped_items: completed.setupSkippedItems.length,
          $insert_id: `setup_checklist_completed:${ctx.memberId}`,
        }),
      );
    }),
  ),
};
