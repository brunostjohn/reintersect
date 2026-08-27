import { TransactionService } from "@reintersect/effect/clientServices";
import {
  AgentMessageFeedbackRating,
  Cuid2Schema,
  ModelProviderSchema,
  ReasoningEffort,
  UlidSchema,
} from "@reintersect/effect/schema";
import { Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { GenerationInProgressException, NotAllowedException } from "#effect/errors";
import {
  accessibleAgentConversationById,
  ownedAgentConversationById,
  reactableAgentConversationById,
  writableAgentConversationById,
} from "#helpers/index";

export const AGENT_MESSAGE_SCHEMA_VERSION = 1;
export const GENERATION_REQUEST_STALE_MS = 30_000;

export interface GenerationLifecycleFields {
  ongoingStreamId: string | null;
  generationRequestedAt: number | null;
}

export const isGenerationActive = (conversation: GenerationLifecycleFields, now: number) =>
  conversation.ongoingStreamId !== null ||
  (conversation.generationRequestedAt !== null &&
    now - conversation.generationRequestedAt < GENERATION_REQUEST_STALE_MS);

export const assistantPlaceholderMessage = (assistantMessageId: string, startedAt: number) => ({
  id: assistantMessageId,
  role: "assistant" as const,
  parts: [{ type: "step-start" as const, startedAt }],
  metadata: { timing: { startedAt, steps: [] } },
});

export const StartGenerationArgsSchema = Schema.Struct({
  conversationId: Cuid2Schema,
  streamId: Cuid2Schema,
  eventId: UlidSchema,
  assistantMessageId: Cuid2Schema,
  assistantEventId: UlidSchema,
  participantId: Schema.optional(Cuid2Schema),
  startedAt: Schema.Int,
  modelProvider: ModelProviderSchema,
  modelId: Schema.String,
  reasoningEffort: Schema.optional(ReasoningEffort),
  userMessage: Schema.Struct({
    id: Cuid2Schema,
    content: Schema.Any,
  }),
});

const upsertParticipant = Effect.fn("ai.upsertParticipant")(function* (options: {
  conversationId: string;
  memberId: string;
  participantId: string | undefined;
  now: number;
}) {
  const tx = yield* TransactionService;

  const existing = yield* tx
    .run(
      builder.memberAgentConversationParticipant
        .where("conversationId", "=", options.conversationId)
        .where("memberId", "=", options.memberId)
        .one(),
    )
    .pipe(Effect.map(Option.fromNullable));

  yield* Option.match(existing, {
    onSome: ({ id }) =>
      tx.mutate.memberAgentConversationParticipant.update({
        id,
        lastParticipatedAt: options.now,
        updatedAt: options.now,
      }),
    onNone: () =>
      Effect.transposeMapOption(Option.fromNullable(options.participantId), (participantId) =>
        tx.mutate.memberAgentConversationParticipant.insert({
          id: participantId,
          memberId: options.memberId,
          conversationId: options.conversationId,
          lastParticipatedAt: options.now,
          createdAt: options.now,
          updatedAt: options.now,
        }),
      ),
  });
});

export const aiClientMutators = {
  createConversation: defineEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      participantId: Schema.optional(Cuid2Schema),
      modelProvider: ModelProviderSchema,
      modelId: Schema.String,
      reasoningEffort: Schema.optional(ReasoningEffort),
    }),
    Effect.fn("ai.createConversation.client")(function* ({
      args: { id, participantId, modelProvider, modelId, reasoningEffort },
      ctx: { memberId, orgId },
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const existing = yield* tx.run(builder.memberAgentConversation.where("id", "=", id).one());

      if (existing) return;

      yield* tx.mutate.memberAgentConversation.insert({
        id,
        memberId,
        organizationId: orgId,
        title: "New Chat",
        modelProvider,
        modelId,
        reasoningEffort,
        hasError: false,
        hasMultipleParticipants: false,
        eventCount: 0,
        messageCount: 0,
        lastMessageAt: now,
        createdAt: now,
        updatedAt: now,
      });

      yield* upsertParticipant({ conversationId: id, memberId, participantId, now });
    }),
  ),
  startGeneration: defineEffectMutator(
    StartGenerationArgsSchema,
    Effect.fn("ai.startGeneration.client")(function* ({
      args: {
        conversationId,
        eventId,
        assistantMessageId,
        assistantEventId,
        participantId,
        startedAt,
        modelProvider,
        modelId,
        reasoningEffort,
        userMessage,
      },
      ctx: { memberId, orgId },
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const existingEvent = yield* tx.run(
        builder.memberAgentConversationEvent.where("id", "=", eventId).one(),
      );

      if (existingEvent) return;

      const conversation = yield* tx
        .run(
          writableAgentConversationById(
            { memberId },
            conversationId,
          )(builder.memberAgentConversation).one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      yield* Option.match(conversation, {
        onSome: () => Effect.void,
        onNone: () =>
          tx.run(builder.memberAgentConversation.where("id", "=", conversationId).one()).pipe(
            Effect.map(Option.fromNullable),
            Effect.filterOrFail(
              Option.isNone,
              () =>
                new NotAllowedException({
                  message: "You don't have access to this conversation.",
                }),
            ),
          ),
      });

      yield* Option.match(conversation, {
        onNone: () =>
          tx.mutate.memberAgentConversation.insert({
            id: conversationId,
            memberId,
            organizationId: orgId,
            title: "New Chat",
            modelProvider,
            modelId,
            reasoningEffort,
            generationRequestedAt: now,
            generationRequestedById: memberId,
            hasError: false,
            hasMultipleParticipants: false,
            eventCount: 2,
            messageCount: 2,
            lastMessageAt: now,
            createdAt: now,
            updatedAt: now,
          }),
        onSome: (current) =>
          Effect.if(isGenerationActive(current, now), {
            onTrue: () =>
              new GenerationInProgressException({
                message: "A generation is already running for this conversation.",
              }),
            onFalse: () =>
              tx.mutate.memberAgentConversation.update({
                id: conversationId,
                generationRequestedAt: now,
                generationRequestedById: memberId,
                hasError: false,
                ...(current.memberId !== memberId &&
                  !current.hasMultipleParticipants && { hasMultipleParticipants: true }),
                modelProvider,
                modelId,
                ...(reasoningEffort !== undefined && { reasoningEffort }),
                eventCount: current.eventCount + 2,
                messageCount: current.messageCount + 2,
                lastMessageAt: now,
                updatedAt: now,
              }),
          }),
      });

      yield* upsertParticipant({ conversationId, memberId, participantId, now });

      yield* tx.mutate.memberAgentConversationUserMessage.upsert({
        id: userMessage.id,
        conversationId,
        authorId: memberId,
        content: userMessage.content,
        schemaVersion: AGENT_MESSAGE_SCHEMA_VERSION,
        createdAt: now,
        updatedAt: now,
      });

      yield* tx.mutate.memberAgentConversationEvent.upsert({
        id: eventId,
        conversationId,
        sortPath: eventId,
        userMessageId: userMessage.id,
      });

      yield* tx.mutate.memberAgentConversationAssistantMessage.upsert({
        id: assistantMessageId,
        conversationId,
        triggeredById: memberId,
        message: assistantPlaceholderMessage(assistantMessageId, startedAt),
        schemaVersion: AGENT_MESSAGE_SCHEMA_VERSION,
        modelProvider,
        modelId,
        reasoningEffort,
        createdAt: now,
        updatedAt: now,
      });

      yield* tx.mutate.memberAgentConversationEvent.upsert({
        id: assistantEventId,
        conversationId,
        sortPath: assistantEventId,
        assistantMessageId,
      });
    }),
  ),
  regenerateAssistantMessage: defineEffectMutator(
    Schema.Struct({
      conversationId: Cuid2Schema,
      assistantMessageId: Cuid2Schema,
    }),
    Effect.fn("ai.regenerateAssistantMessage.client")(function* ({
      args: { conversationId, assistantMessageId },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const conversation = yield* tx
        .run(
          writableAgentConversationById(
            { memberId },
            conversationId,
          )(builder.memberAgentConversation).one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      if (isGenerationActive(conversation, now)) {
        return yield* new GenerationInProgressException({
          message: "A generation is already running for this conversation.",
        });
      }

      const event = yield* tx
        .run(
          builder.memberAgentConversationEvent
            .where("conversationId", "=", conversationId)
            .where("assistantMessageId", "=", assistantMessageId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const trailing = yield* tx.run(
        builder.memberAgentConversationEvent
          .where("conversationId", "=", conversationId)
          .where("sortPath", ">", event.sortPath)
          .related("userMessage"),
      );

      const foreignTail = trailing.some(
        ({ userMessage }) => userMessage != null && userMessage.authorId !== memberId,
      );

      if (foreignTail) {
        return yield* new NotAllowedException({
          message: "Another participant has replied after this message.",
        });
      }

      yield* tx.mutate.memberAgentConversationEvent.delete({ id: event.id });
      yield* tx.mutate.memberAgentConversationAssistantMessage.delete({ id: assistantMessageId });

      yield* tx.mutate.memberAgentConversation.update({
        id: conversationId,
        eventCount: Math.max(0, conversation.eventCount - 1),
        messageCount: Math.max(0, conversation.messageCount - 1),
        lastMessageAt: now,
        updatedAt: now,
      });
    }),
  ),
  editUserMessage: defineEffectMutator(
    Schema.Struct({
      conversationId: Cuid2Schema,
      userMessageId: Cuid2Schema,
      content: Schema.Any,
    }),
    Effect.fn("ai.editUserMessage.client")(function* ({
      args: { conversationId, userMessageId, content },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const conversation = yield* tx
        .run(
          writableAgentConversationById(
            { memberId },
            conversationId,
          )(builder.memberAgentConversation).one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      if (isGenerationActive(conversation, now)) {
        return yield* new GenerationInProgressException({
          message: "A generation is already running for this conversation.",
        });
      }

      const message = yield* tx
        .run(
          builder.memberAgentConversationUserMessage
            .where("id", "=", userMessageId)
            .where("conversationId", "=", conversationId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      if (message.authorId !== memberId) {
        return yield* new NotAllowedException({
          message: "Only the author can edit this message.",
        });
      }

      const event = yield* tx
        .run(
          builder.memberAgentConversationEvent
            .where("conversationId", "=", conversationId)
            .where("userMessageId", "=", userMessageId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const trailing = yield* tx.run(
        builder.memberAgentConversationEvent
          .where("conversationId", "=", conversationId)
          .where("sortPath", ">", event.sortPath)
          .related("userMessage"),
      );

      const foreignTail = trailing.some(
        ({ userMessage }) => userMessage != null && userMessage.authorId !== memberId,
      );

      if (foreignTail) {
        return yield* new NotAllowedException({
          message: "Another participant has replied after this message.",
        });
      }

      yield* tx.mutate.memberAgentConversationUserMessage.update({
        id: userMessageId,
        content,
        updatedAt: now,
      });

      yield* Effect.forEach(trailing, (trailingEvent) =>
        Effect.gen(function* () {
          yield* tx.mutate.memberAgentConversationEvent.delete({ id: trailingEvent.id });

          if (trailingEvent.assistantMessageId) {
            yield* tx.mutate.memberAgentConversationAssistantMessage.delete({
              id: trailingEvent.assistantMessageId,
            });
          }

          if (trailingEvent.systemEventId) {
            yield* tx.mutate.memberAgentConversationSystemEvent.delete({
              id: trailingEvent.systemEventId,
            });
          }

          if (trailingEvent.userMessageId) {
            yield* tx.mutate.memberAgentConversationUserMessage.delete({
              id: trailingEvent.userMessageId,
            });
          }
        }),
      );

      const removedMessages = trailing.filter(
        ({ assistantMessageId, userMessageId: trailingUserMessageId }) =>
          Boolean(assistantMessageId) || Boolean(trailingUserMessageId),
      ).length;

      yield* tx.mutate.memberAgentConversation.update({
        id: conversationId,
        eventCount: Math.max(0, conversation.eventCount - trailing.length),
        messageCount: Math.max(0, conversation.messageCount - removedMessages),
        lastMessageAt: now,
        updatedAt: now,
      });
    }),
  ),
  setMessageFeedback: defineEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      conversationId: Cuid2Schema,
      assistantMessageId: Cuid2Schema,
      rating: AgentMessageFeedbackRating,
      reason: Schema.NullOr(Schema.Trim.pipe(Schema.nonEmptyString())),
    }),
    Effect.fn("ai.setMessageFeedback.client")(function* ({
      args: { id, conversationId, assistantMessageId, rating, reason },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* tx
        .run(
          builder.memberAgentConversationEvent
            .where("conversationId", "=", conversationId)
            .where("assistantMessageId", "=", assistantMessageId)
            .whereExists(
              "conversation",
              reactableAgentConversationById({ memberId }, conversationId),
              {
                scalar: true,
              },
            )
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const existing = yield* tx.run(
        builder.memberAgentConversationMessageFeedback
          .where("assistantMessageId", "=", assistantMessageId)
          .where("memberId", "=", memberId)
          .one(),
      );

      if (existing) {
        yield* tx.mutate.memberAgentConversationMessageFeedback.update({
          id: existing.id,
          rating,
          reason,
          updatedAt: now,
        });

        return;
      }

      yield* tx.mutate.memberAgentConversationMessageFeedback.insert({
        id,
        memberId,
        assistantMessageId,
        rating,
        reason,
        createdAt: now,
        updatedAt: now,
      });
    }),
  ),
  clearMessageFeedback: defineEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
    }),
    Effect.fn("ai.clearMessageFeedback.client")(function* ({ args: { id }, ctx: { memberId } }) {
      const tx = yield* TransactionService;

      yield* tx
        .run(
          builder.memberAgentConversationMessageFeedback
            .where("id", "=", id)
            .where("memberId", "=", memberId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.memberAgentConversationMessageFeedback.delete({ id });
    }),
  ),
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
  markConversationRead: defineEffectMutator(
    Schema.Struct({
      conversationId: Cuid2Schema,
      readStateId: Cuid2Schema,
      lastReadAt: Schema.Number,
    }),
    Effect.fn("ai.markConversationRead.client")(function* ({
      args: { conversationId, readStateId, lastReadAt },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;

      yield* tx
        .run(
          accessibleAgentConversationById(
            { memberId },
            conversationId,
          )(builder.memberAgentConversation).one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const existing = yield* tx
        .run(
          builder.memberAgentConversationRead
            .where("conversationId", "=", conversationId)
            .where("memberId", "=", memberId)
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      yield* Option.match(existing, {
        onSome: (read) =>
          tx.mutate.memberAgentConversationRead
            .update({
              id: read.id,
              lastReadAt: Math.max(read.lastReadAt, lastReadAt),
              markedUnreadAt: null,
            })
            .pipe(Effect.when(() => read.lastReadAt < lastReadAt || read.markedUnreadAt !== null)),
        onNone: () =>
          tx.mutate.memberAgentConversationRead.insert({
            id: readStateId,
            memberId,
            conversationId,
            lastReadAt,
          }),
      });
    }),
  ),
  markConversationUnread: defineEffectMutator(
    Schema.Struct({
      conversationId: Cuid2Schema,
      readStateId: Cuid2Schema,
    }),
    Effect.fn("ai.markConversationUnread.client")(function* ({
      args: { conversationId, readStateId },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* tx
        .run(
          accessibleAgentConversationById(
            { memberId },
            conversationId,
          )(builder.memberAgentConversation).one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const existing = yield* tx
        .run(
          builder.memberAgentConversationRead
            .where("conversationId", "=", conversationId)
            .where("memberId", "=", memberId)
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      yield* Option.match(existing, {
        onSome: ({ id }) =>
          tx.mutate.memberAgentConversationRead.update({ id, markedUnreadAt: now }),
        onNone: () =>
          tx.mutate.memberAgentConversationRead.insert({
            id: readStateId,
            memberId,
            conversationId,
            lastReadAt: 0,
            markedUnreadAt: now,
          }),
      });
    }),
  ),
  muteConversation: defineEffectMutator(
    Schema.Struct({
      conversationId: Cuid2Schema,
      muteId: Cuid2Schema,
    }),
    Effect.fn("ai.muteConversation.client")(function* ({
      args: { conversationId, muteId },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* tx
        .run(
          accessibleAgentConversationById(
            { memberId },
            conversationId,
          )(builder.memberAgentConversation).one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const existing = yield* tx.run(
        builder.memberAgentConversationMute
          .where("conversationId", "=", conversationId)
          .where("memberId", "=", memberId)
          .one(),
      );

      if (existing) return;

      yield* tx.mutate.memberAgentConversationMute.insert({
        id: muteId,
        memberId,
        conversationId,
        createdAt: now,
      });
    }),
  ),
  unmuteConversation: defineEffectMutator(
    Schema.Struct({
      conversationId: Cuid2Schema,
    }),
    Effect.fn("ai.unmuteConversation.client")(function* ({
      args: { conversationId },
      ctx: { memberId },
    }) {
      const tx = yield* TransactionService;

      yield* tx
        .run(
          accessibleAgentConversationById(
            { memberId },
            conversationId,
          )(builder.memberAgentConversation).one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const existing = yield* tx
        .run(
          builder.memberAgentConversationMute
            .where("conversationId", "=", conversationId)
            .where("memberId", "=", memberId)
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      yield* Effect.transposeMapOption(existing, ({ id }) =>
        tx.mutate.memberAgentConversationMute.delete({ id }),
      );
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

      yield* tx
        .run(writableAgentConversationById({ memberId }, id)(builder.memberAgentConversation).one())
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
        .run(writableAgentConversationById({ memberId }, id)(builder.memberAgentConversation).one())
        .pipe(Effect.andThen(Option.fromNullable));

      yield* tx.mutate.memberAgentConversation.update({ id, reasoningEffort });
    }),
  ),
};
