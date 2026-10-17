import { invalidateUserPublicPages } from "@reintersect/background-jobs";
import { TransactionService } from "@reintersect/effect/clientServices";
import {
  ActivityInvalidationSchema,
  memberStatusScopeKey,
  orgActivityChannel,
} from "@reintersect/effect/schema";
import { AnalyticsService, RedisClientService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { memberPresence, withMemberPresence } from "@reintersect/zero/helpers";
import {
  CircleAgentModelArgsSchema,
  CustomStatusArgsSchema,
  lockMemberRow,
  memberClientMutators,
  PresenceOverrideArgsSchema,
  requireStatusUntil,
  SetupItemSlugSchema,
  TimeZoneSchema,
} from "@reintersect/zero/mutations";
import { Clock, Effect, Option, Schema } from "effect";
import { scheduleUserMembersSync } from "#meilisearchSync";
import { validateCircleAgentModel } from "#mutations/server/circleAgentModel";
import { defineServerEffectMutator } from "#zero/effect/server";

const currentMemberStatus = Effect.fn("member.currentStatus")(function* (memberId: string) {
  const tx = yield* TransactionService;

  return yield* tx
    .run(withMemberPresence(builder.member.where("id", "=", memberId)).one())
    .pipe(Effect.map((row) => Option.map(Option.fromNullable(row), memberPresence)));
});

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
  setPresenceOverride: defineServerEffectMutator(
    PresenceOverrideArgsSchema,
    Effect.fn("member.setPresenceOverride.server")(function* ({
      args: { override, until, duration, source },
      ctx,
    }) {
      const analytics = yield* AnalyticsService;
      const redis = yield* RedisClientService;

      yield* requireStatusUntil(override === null ? null : until);

      const previous = yield* currentMemberStatus(ctx.memberId);
      const previousOverride = Option.flatMapNullable(previous, (row) => row.presenceOverride);

      yield* memberClientMutators.setPresenceOverride.effect({
        args: { override, until, duration, source },
        ctx,
      });

      const channel = yield* redis.subscribe(orgActivityChannel(ctx.orgId));

      yield* channel
        .forSchema(ActivityInvalidationSchema)
        .publish({ scopeKey: memberStatusScopeKey(ctx.memberId) })
        .pipe(
          defer,
          Effect.when(
            () => override === "invisible" || Option.contains(previousOverride, "invisible"),
          ),
        );
      yield* analytics
        .sessionFromCtx(ctx)
        .capture("member_status_set", {
          status: override ?? "online",
          duration: duration ?? null,
          source: source ?? null,
        })
        .pipe(
          defer,
          Effect.when(() => override !== null || Option.isSome(previousOverride)),
        );
    }),
  ),
  setCustomStatus: defineServerEffectMutator(
    CustomStatusArgsSchema,
    Effect.fn("member.setCustomStatus.server")(function* ({
      args: { emoji, text, until, duration, source },
      ctx,
    }) {
      const analytics = yield* AnalyticsService;

      yield* requireStatusUntil(until);
      yield* memberClientMutators.setCustomStatus.effect({
        args: { emoji, text, until, duration, source },
        ctx,
      });

      yield* defer(
        analytics.sessionFromCtx(ctx).capture("member_custom_status_set", {
          has_text: (text?.trim().length ?? 0) > 0,
          duration: duration ?? null,
          source: source ?? null,
        }),
      );
    }),
  ),
  clearCustomStatus: defineServerEffectMutator(
    Schema.Struct({}),
    Effect.fn("member.clearCustomStatus.server")(function* ({ args, ctx }) {
      const analytics = yield* AnalyticsService;

      const previous = yield* currentMemberStatus(ctx.memberId);

      yield* memberClientMutators.clearCustomStatus.effect({ args, ctx });

      yield* analytics
        .sessionFromCtx(ctx)
        .capture("member_custom_status_cleared", {})
        .pipe(
          defer,
          Effect.when(() => Option.exists(previous, (row) => row.customStatusEmoji !== null)),
        );
    }),
  ),
  setDndCallsRing: defineServerEffectMutator(
    Schema.Struct({ enabled: Schema.Boolean }),
    Effect.fn("member.setDndCallsRing.server")(function* ({ args: { enabled }, ctx }) {
      const analytics = yield* AnalyticsService;

      yield* memberClientMutators.setDndCallsRing.effect({ args: { enabled }, ctx });
      yield* defer(
        analytics.sessionFromCtx(ctx).capture("member_dnd_call_rings_toggled", { enabled }),
      );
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
