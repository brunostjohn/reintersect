import { TransactionService } from "@reintersect/effect/clientServices";
import { ModelProviderSchema } from "@reintersect/effect/schema";
import { Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";

export const aiClientMutators = {
  disconnectProvider: defineEffectMutator(
    Schema.Struct({
      provider: ModelProviderSchema,
    }),
    Effect.fn("ai.disconnectProvider.client")(function* ({ args: { provider }, ctx: { userId } }) {
      const tx = yield* TransactionService;

      const { id } = yield* tx
        .run(
          builder.thirdPartyModelAuth
            .where("provider", "=", provider)
            .where("userId", "=", userId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.thirdPartyModelAuth.delete({ id });
    }),
  ),
};
