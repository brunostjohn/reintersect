import { TransactionService } from "@reintersect/effect/clientServices";
import { ModelProviderSchema, ReasoningEffort } from "@reintersect/effect/schema";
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
  conversationTitle: defineEffectMutator(
    Schema.Struct({
      id: Schema.String,
      title: Schema.String,
    }),
    Effect.fn("ai.conversationTitle.client")(function* ({
      args: { id, title },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;

      yield* tx
        .run(
          builder.memberAgentConversation
            .where("id", "=", id)
            .where("memberId", "=", memberId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.memberAgentConversation.update({ id, title });
    }),
  ),
  setConversationModel: defineEffectMutator(
    Schema.Struct({
      id: Schema.String,
      modelProvider: ModelProviderSchema,
      modelId: Schema.String,
    }),
    Effect.fn("ai.setConversationModel.client")(function* ({
      args: { id, modelProvider, modelId },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;

      yield* tx
        .run(
          builder.memberAgentConversation
            .where("id", "=", id)
            .where("memberId", "=", memberId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.memberAgentConversation.update({ id, modelProvider, modelId });
    }),
  ),
  setConversationReasoningEffort: defineEffectMutator(
    Schema.Struct({
      id: Schema.String,
      reasoningEffort: ReasoningEffort,
    }),
    Effect.fn("ai.setConversationReasoningEffort.client")(function* ({
      args: { id, reasoningEffort },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;

      yield* tx
        .run(
          builder.memberAgentConversation
            .where("id", "=", id)
            .where("memberId", "=", memberId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.memberAgentConversation.update({ id, reasoningEffort });
    }),
  ),
};
