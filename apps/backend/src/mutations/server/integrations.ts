import { TransactionService } from "@reintersect/effect/clientServices";
import { IntegrationProviderSchema, integrationToolkitSlug } from "@reintersect/effect/schema";
import { AnalyticsService, unlinkComposioAccount } from "@reintersect/effect/services";
import { defer, logAndIgnoreFailure } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { integrationsClientMutators } from "@reintersect/zero/mutations";
import { Effect, Option, Schema } from "effect";
import { defineServerEffectMutator } from "#zero/effect/server";

export const integrationsServerMutators = {
  disconnect: defineServerEffectMutator(
    Schema.Struct({
      provider: IntegrationProviderSchema,
    }),
    Effect.fn("integrations.disconnect.server")(function* ({ args: { provider }, ctx }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;

      const session = analytics.sessionFromCtx(ctx);

      const connection = yield* tx
        .run(
          builder.integrationConnection
            .where("memberId", "=", ctx.memberId)
            .where("provider", "=", provider)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* integrationsClientMutators.disconnect.effect({ args: { provider }, ctx });

      yield* Option.match(Option.fromNullable(connection.composioConnectedAccountId), {
        onNone: () => Effect.void,
        onSome: (composioConnectedAccountId) =>
          defer(
            unlinkComposioAccount(composioConnectedAccountId).pipe(
              logAndIgnoreFailure({
                label: "integrations.disconnect.server.unlinkComposioAccount",
              }),
            ),
          ),
      });

      yield* defer(
        session.capture("connection_removed", {
          toolkit_slug: integrationToolkitSlug(provider),
          scope: "member",
        }),
      );
    }),
  ),
};
