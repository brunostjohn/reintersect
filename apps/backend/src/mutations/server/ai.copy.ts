import { createId } from "@paralleldrive/cuid2";
import { createUlid } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import { accessibleAgentConversationById } from "@reintersect/zero/helpers";
import {
  aiCopyClientMutators,
  CopyConversationArgsSchema,
  MAX_COPY_EVENTS,
  settledCopiedAssistantMessage,
} from "@reintersect/zero/mutations";
import { Array, Clock, Effect, Option } from "effect";
import { defineServerEffectMutator } from "#zero/effect/server";

export const aiCopyServerMutators = {
  copyConversation: defineServerEffectMutator(
    CopyConversationArgsSchema,
    Effect.fn("ai.copyConversation.server")(function* ({
      args: { sourceConversationId, newConversationId, participantId, readStateId },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;
      const now = yield* Clock.currentTimeMillis;

      const existing = yield* tx.run(
        builder.memberAgentConversation.where("id", "=", newConversationId).one(),
      );

      if (existing) return;

      const source = yield* tx
        .run(
          accessibleAgentConversationById(
            { memberId: ctx.memberId },
            sourceConversationId,
          )(builder.memberAgentConversation).one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      if (source.eventCount > MAX_COPY_EVENTS) {
        return yield* new NotAllowedException({
          message: "This conversation is too large to copy",
        });
      }

      yield* aiCopyClientMutators.copyConversation.effect({
        args: { sourceConversationId, newConversationId, participantId, readStateId },
        ctx,
      });

      const events = yield* tx.run(
        builder.memberAgentConversationEvent
          .where("conversationId", "=", sourceConversationId)
          .orderBy("sortPath", "asc")
          .limit(MAX_COPY_EVENTS + 1)
          .related("userMessage")
          .related("assistantMessage")
          .related("systemEvent"),
      );

      if (events.length > MAX_COPY_EVENTS) {
        return yield* new NotAllowedException({
          message: "This conversation is too large to copy",
        });
      }

      const copied = yield* Effect.forEach(events, (event) =>
        Effect.gen(function* () {
          if (event.userMessage) {
            const messageId = createId();

            yield* tx.mutate.memberAgentConversationUserMessage.insert({
              id: messageId,
              conversationId: newConversationId,
              authorId: event.userMessage.authorId,
              content: event.userMessage.content,
              schemaVersion: event.userMessage.schemaVersion,
              createdAt: event.userMessage.createdAt,
              updatedAt: event.userMessage.updatedAt,
            });
            yield* tx.mutate.memberAgentConversationEvent.insert({
              id: createUlid(now),
              conversationId: newConversationId,
              sortPath: event.sortPath,
              userMessageId: messageId,
            });

            return Option.some("message" as const);
          }

          if (event.assistantMessage) {
            const messageId = createId();
            const settled = settledCopiedAssistantMessage(
              event.assistantMessage.message,
              messageId,
            );

            if (Option.isNone(settled)) return Option.none();

            yield* tx.mutate.memberAgentConversationAssistantMessage.insert({
              id: messageId,
              conversationId: newConversationId,
              triggeredById: event.assistantMessage.triggeredById,
              message: settled.value,
              schemaVersion: event.assistantMessage.schemaVersion,
              modelProvider: event.assistantMessage.modelProvider,
              modelId: event.assistantMessage.modelId,
              reasoningEffort: event.assistantMessage.reasoningEffort,
              createdAt: event.assistantMessage.createdAt,
              updatedAt: event.assistantMessage.updatedAt,
            });
            yield* tx.mutate.memberAgentConversationEvent.insert({
              id: createUlid(now),
              conversationId: newConversationId,
              sortPath: event.sortPath,
              assistantMessageId: messageId,
            });

            return Option.some("message" as const);
          }

          if (event.systemEvent) {
            const systemEventId = createId();

            yield* tx.mutate.memberAgentConversationSystemEvent.insert({
              id: systemEventId,
              conversationId: newConversationId,
              actorId: event.systemEvent.actorId,
              kind: event.systemEvent.kind,
              data: event.systemEvent.data,
              schemaVersion: event.systemEvent.schemaVersion,
              createdAt: event.systemEvent.createdAt,
              updatedAt: event.systemEvent.updatedAt,
            });
            yield* tx.mutate.memberAgentConversationEvent.insert({
              id: createUlid(now),
              conversationId: newConversationId,
              sortPath: event.sortPath,
              systemEventId,
            });

            return Option.some("system" as const);
          }

          return Option.none();
        }),
      );

      const copiedKinds = Array.getSomes(copied);

      yield* tx.mutate.memberAgentConversation.update({
        id: newConversationId,
        eventCount: copiedKinds.length,
        messageCount: Array.filter(copiedKinds, (kind) => kind === "message").length,
      });

      const summaries = yield* tx.run(
        builder.memberAgentConversationSummary
          .where("memberAgentConversationId", "=", sourceConversationId)
          .where("deletedAt", "IS", null),
      );

      yield* Effect.forEach(
        summaries,
        (summary) =>
          tx.mutate.memberAgentConversationSummary.insert({
            id: createId(),
            memberAgentConversationId: newConversationId,
            summary: summary.summary,
            createdAt: summary.createdAt,
            updatedAt: summary.updatedAt,
          }),
        { discard: true },
      );

      const artifacts = yield* tx.run(
        builder.memberAgentConversationArtifact
          .where("memberAgentConversationId", "=", sourceConversationId)
          .where("deletedAt", "IS", null),
      );

      yield* Effect.forEach(
        artifacts,
        (artifact) =>
          tx.mutate.memberAgentConversationArtifact.insert({
            id: createId(),
            memberAgentConversationId: newConversationId,
            artifactType: artifact.artifactType,
            artifactData: artifact.artifactData,
            createdAt: artifact.createdAt,
            updatedAt: artifact.updatedAt,
          }),
        { discard: true },
      );

      const session = analytics.sessionFromCtx(ctx);

      yield* defer(
        session.capture("agent_conversation_copied", {
          conversation_id: newConversationId,
          source_conversation_id: sourceConversationId,
        }),
      );
    }),
  ),
};
