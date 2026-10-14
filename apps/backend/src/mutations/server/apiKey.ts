import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { apiKeyClientMutators, SoftDeleteApiKeyArgsSchema } from "@reintersect/zero/mutations";
import { Effect } from "effect";
import { defineServerEffectMutator } from "#zero/effect/server";

export const apiKeyServerMutators = {
  softDelete: defineServerEffectMutator(
    SoftDeleteApiKeyArgsSchema,
    Effect.fn("apiKey.softDelete.server")(function* ({ args, ctx }) {
      const analytics = yield* AnalyticsService;

      yield* apiKeyClientMutators.softDelete.effect({ args, ctx });

      yield* defer(
        analytics.sessionFromCtx(ctx).capture("api_key_deleted", {
          api_key_id: args.id,
          $insert_id: `api-key-deleted-${args.id}`,
        }),
      );
    }),
  ),
};
