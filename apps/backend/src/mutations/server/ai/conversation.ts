import { ModelProviderSchema } from "@reintersect/effect/schema";
import { defer } from "@reintersect/effect/utils";
import { aiClientMutators } from "@reintersect/zero/mutations";
import { Effect, Schema } from "effect";
import { invalidateAvailableModels } from "#availableModelsCache";
import { defineServerEffectMutator } from "#zero/effect/server";

export const aiConversationServerMutators = {
  disconnectProvider: defineServerEffectMutator(
    Schema.Struct({
      provider: ModelProviderSchema,
    }),
    Effect.fn("ai.disconnectProvider.server")(function* ({ args, ctx }) {
      yield* aiClientMutators.disconnectProvider.effect({ args, ctx });

      yield* defer(invalidateAvailableModels(ctx.userId));
    }),
  ),
};
