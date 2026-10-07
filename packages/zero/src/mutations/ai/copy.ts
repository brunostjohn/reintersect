import { TransactionService } from "@reintersect/effect/clientServices";
import { Clock, Effect, Option } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { accessibleAgentConversationById } from "#helpers/index";
import { guardCapability } from "./agentLock.ts";
import { CopyConversationArgsSchema } from "./schemas.ts";

export const aiCopyClientMutators = {
  copyConversation: defineEffectMutator(
    CopyConversationArgsSchema,
    Effect.fn("ai.copyConversation.client")(function* ({
      args: {
        sourceConversationId,
        throughAssistantMessageId,
        newConversationId,
        participantId,
        readStateId,
      },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const existing = yield* tx.run(
        builder.memberAgentConversation.where("id", "=", newConversationId).one(),
      );

      if (existing) return;

      const source = yield* tx
        .run(
          accessibleAgentConversationById(
            { memberId },
            sourceConversationId,
          )(builder.memberAgentConversation).one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* guardCapability({ conversationType: source.conversationType, capability: "copy" });

      yield* tx.mutate.memberAgentConversation.insert({
        id: newConversationId,
        memberId,
        organizationId: source.organizationId,
        purpose: source.purpose,
        conversationType: source.conversationType,
        title: `Copy of ${source.title ?? "New Chat"}`,
        modelProvider: source.modelProvider,
        modelId: source.modelId,
        reasoningEffort: source.reasoningEffort,
        contextWindow: source.contextWindow,
        eventCount: throughAssistantMessageId === undefined ? source.eventCount : 0,
        messageCount: throughAssistantMessageId === undefined ? source.messageCount : 0,
        hasError: false,
        hasMultipleParticipants: source.hasMultipleParticipants,
        lastRespondedAt: throughAssistantMessageId === undefined ? source.lastRespondedAt : null,
        lastRespondedById:
          throughAssistantMessageId === undefined ? source.lastRespondedById : null,
        lastMessageAt: throughAssistantMessageId === undefined ? source.lastMessageAt : now,
        copiedFromId: source.id,
        createdAt: now,
        updatedAt: now,
      });

      yield* tx.mutate.memberAgentConversationParticipant.insert({
        id: participantId,
        memberId,
        conversationId: newConversationId,
        lastParticipatedAt: now,
        createdAt: now,
        updatedAt: now,
      });

      yield* tx.mutate.memberAgentConversationRead.insert({
        id: readStateId,
        memberId,
        conversationId: newConversationId,
        lastReadAt: now,
      });
    }),
  ),
};
