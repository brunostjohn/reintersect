import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema, ModelProviderSchema, ReasoningEffort } from "@reintersect/effect/schema";
import { Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { ownedAgentConversationById, writableAgentConversationById } from "#helpers/index";

const writableConversationInReplica = Effect.fn("ai.writableConversationInReplica")(
  function* (options: { id: string; memberId: string }) {
    const tx = yield* TransactionService;

    const replicated = yield* tx.run(
      builder.memberAgentConversation.where("id", "=", options.id).one(),
    );

    if (replicated == null) return false;

    yield* tx
      .run(
        writableAgentConversationById(
          { memberId: options.memberId },
          options.id,
        )(builder.memberAgentConversation).one(),
      )
      .pipe(Effect.andThen(Option.fromNullable));

    return true;
  },
);

export const aiConversationClientMutators = {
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
        .run(ownedAgentConversationById({ memberId }, id)(builder.memberAgentConversation).one())
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.memberAgentConversation.update({ id, title });
    }),
  ),

  deleteConversation: defineEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
    }),
    Effect.fn("ai.deleteConversation.client")(function* ({ args: { id }, ctx: { memberId } }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* tx
        .run(ownedAgentConversationById({ memberId }, id)(builder.memberAgentConversation).one())
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.memberAgentConversation.update({ id, deletedAt: now });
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

      if (!(yield* writableConversationInReplica({ id, memberId }))) return;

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

      if (!(yield* writableConversationInReplica({ id, memberId }))) return;

      yield* tx.mutate.memberAgentConversation.update({ id, reasoningEffort });
    }),
  ),
};
