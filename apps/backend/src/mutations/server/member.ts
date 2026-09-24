import { TransactionService } from "@reintersect/effect/clientServices";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { memberClientMutators, TimeZoneSchema } from "@reintersect/zero/mutations";
import { Clock, Effect, Option, Schema } from "effect";
import { scheduleUserMembersSync } from "#meilisearchSync";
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
};
