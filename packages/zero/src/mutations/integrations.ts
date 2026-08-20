import { TransactionService } from "@reintersect/effect/clientServices";
import { IntegrationProviderSchema } from "@reintersect/effect/schema";
import { Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";

export const integrationsClientMutators = {
  disconnect: defineEffectMutator(
    Schema.Struct({
      provider: IntegrationProviderSchema,
    }),
    Effect.fn("integrations.disconnect.client")(function* ({
      args: { provider },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;

      const connection = yield* tx
        .run(
          builder.integrationConnection
            .where("memberId", "=", memberId)
            .where("provider", "=", provider)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.integrationConnection.delete({ id: connection.id });
    }),
  ),
};
