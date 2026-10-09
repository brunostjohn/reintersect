import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema, ModelProviderSchema, ReasoningEffort } from "@reintersect/effect/schema";
import { Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { ownedAgentConversationById, writableAgentConversationById } from "#helpers/index";
import { guardAgentModel } from "./agentLock.ts";

const writableConversationInReplica = Effect.fn("ai.writableConversationInReplica")(
  function* (options: { id: string; memberId: string }) {
    const tx = yield* TransactionService;

    const replicated = yield* tx.run(
      builder.memberAgentConversation.where("id", "=", options.id).one(),
    );

    if (replicated == null) return Option.none();

    const writable = yield* tx
      .run(
        writableAgentConversationById(
          { memberId: options.memberId },
          options.id,
        )(builder.memberAgentConversation).one(),
      )
      .pipe(Effect.andThen(Option.fromNullable));

    return Option.some(writable);
  },
);

export const aiConversationClientMutators = {
  disconnectProvider: defineEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
    }),
    Effect.fn("ai.disconnectProvider.client")(function* ({ args: { id }, ctx: { userId } }) {
      const tx = yield* TransactionService;

      yield* tx
        .run(builder.thirdPartyModelAuth.where("id", "=", id).where("userId", "=", userId).one())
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

  archiveConversation: defineEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
    }),
    Effect.fn("ai.archiveConversation.client")(function* ({ args: { id }, ctx: { memberId } }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* tx
        .run(ownedAgentConversationById({ memberId }, id)(builder.memberAgentConversation).one())
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.memberAgentConversation.update({ id, archivedAt: now });
    }),
  ),

  unarchiveConversation: defineEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
    }),
    Effect.fn("ai.unarchiveConversation.client")(function* ({ args: { id }, ctx: { memberId } }) {
      const tx = yield* TransactionService;

      const replicated = yield* tx.run(builder.memberAgentConversation.where("id", "=", id).one());

      if (replicated == null) return;

      yield* tx
        .run(ownedAgentConversationById({ memberId }, id)(builder.memberAgentConversation).one())
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.memberAgentConversation.update({ id, archivedAt: null });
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

      const chatLink = yield* tx.run(
        builder.publicLink.where("agentConversationId", "=", id).one(),
      );

      if (chatLink !== undefined) yield* tx.mutate.publicLink.delete({ id: chatLink.id });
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

      const conversation = yield* writableConversationInReplica({ id, memberId });

      if (Option.isNone(conversation)) return;

      yield* guardAgentModel({
        conversationType: conversation.value.conversationType,
        modelProvider,
      });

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

      if (Option.isNone(yield* writableConversationInReplica({ id, memberId }))) return;

      yield* tx.mutate.memberAgentConversation.update({ id, reasoningEffort });
    }),
  ),
};
