import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { clampSortPath } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import {
  AgentMessageFeedbackRating,
  Cuid2Schema,
  ModelProviderSchema,
  ReasoningEffort,
} from "@reintersect/effect/schema";
import {
  AnalyticsService,
  RedisClientService,
  validateModelSelection,
} from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { TiptapContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import { builder } from "@reintersect/zero";
import {
  GenerationInProgressException,
  NotAllowedException,
} from "@reintersect/zero/effect/errors";
import { writableAgentConversationById } from "@reintersect/zero/helpers";
import {
  AGENT_MESSAGE_SCHEMA_VERSION,
  aiClientMutators,
  assistantPlaceholderMessage,
  isGenerationActive,
  StartGenerationArgsSchema,
} from "@reintersect/zero/mutations";
import { Clock, Effect, Option, Schema } from "effect";
import { invalidateAvailableModels } from "#availableModelsCache";
import { defineServerEffectMutator } from "#zero/effect/server";

export const aiServerMutators = {
  createConversation: defineServerEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      participantId: Schema.optional(Cuid2Schema),
      modelProvider: ModelProviderSchema,
      modelId: Schema.String,
      reasoningEffort: Schema.optional(ReasoningEffort),
    }),
    Effect.fn("ai.createConversation.server")(function* ({
      args: { id, participantId, modelProvider, modelId, reasoningEffort },
      ctx: { memberId, orgId },
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const existing = yield* tx
        .run(builder.memberAgentConversation.where("id", "=", id).one())
        .pipe(Effect.map(Option.fromNullable));

      yield* Option.match(existing, {
        onNone: () =>
          Effect.gen(function* () {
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

            yield* tx.mutate.memberAgentConversationParticipant.insert({
              id: participantId ?? createId(),
              memberId,
              conversationId: id,
              lastParticipatedAt: now,
              createdAt: now,
              updatedAt: now,
            });
          }),
        onSome: (conversation) =>
          Effect.succeed(conversation).pipe(
            Effect.filterOrFail(
              (owned) => owned.memberId === memberId,
              () =>
                new NotAllowedException({
                  message: "This conversation belongs to another member.",
                }),
            ),
            Effect.asVoid,
          ),
      });
    }),
  ),
  startGeneration: defineServerEffectMutator(
    Schema.Struct({
      ...StartGenerationArgsSchema.fields,
      userMessage: Schema.Struct({
        id: Cuid2Schema,
        content: TiptapContentSchema,
      }),
    }),
    Effect.fn("ai.startGeneration.server")(function* ({
      args: {
        conversationId,
        streamId,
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
      ctx: { memberId, orgId, userId },
    }) {
      const tx = yield* TransactionService;
      const redis = yield* RedisClientService;
      const scheduleJob = yield* BackgroundJobs;
      const now = yield* Clock.currentTimeMillis;

      yield* Effect.annotateCurrentSpan({
        "chat.stream_id": streamId,
        "gen_ai.conversation.id": conversationId,
        "gen_ai.provider.name": modelProvider,
        "gen_ai.request.model": modelId,
      });

      const existingEvent = yield* tx.run(
        builder.memberAgentConversationEvent.where("id", "=", eventId).one(),
      );

      if (existingEvent) return;

      yield* validateModelSelection({ modelProvider, userId, modelId, reasoningEffort }).pipe(
        Effect.catchTags({
          ModelCredentialsMissingError: () =>
            new NotAllowedException({
              message: "Connect this model provider before sending.",
            }),
          ModelNotAvailableError: () =>
            new NotAllowedException({
              message: "This model isn't available on your subscription.",
            }),
          ReasoningEffortUnsupportedError: () =>
            new NotAllowedException({
              message: "This model doesn't support the selected reasoning effort.",
            }),
        }),
      );

      const conversation = yield* tx
        .run(
          writableAgentConversationById(
            { memberId },
            conversationId,
          )(builder.memberAgentConversation).one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      yield* Option.match(conversation, {
        onNone: () =>
          Effect.gen(function* () {
            const shadowed = yield* tx
              .run(builder.memberAgentConversation.where("id", "=", conversationId).one())
              .pipe(Effect.map(Option.fromNullable));

            if (Option.isSome(shadowed)) {
              return yield* new NotAllowedException({
                message: "You don't have access to this conversation.",
              });
            }

            yield* tx.mutate.memberAgentConversation.insert({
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
            });
          }),
        onSome: (current) =>
          Effect.gen(function* () {
            if (isGenerationActive(current, now)) {
              return yield* new GenerationInProgressException({
                message: "A generation is already running for this conversation.",
              });
            }

            yield* tx.mutate.memberAgentConversation.update({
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
            });
          }),
      });

      const participant = yield* tx
        .run(
          builder.memberAgentConversationParticipant
            .where("conversationId", "=", conversationId)
            .where("memberId", "=", memberId)
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      yield* Option.match(participant, {
        onSome: ({ id }) =>
          tx.mutate.memberAgentConversationParticipant.update({
            id,
            lastParticipatedAt: now,
            updatedAt: now,
          }),
        onNone: () =>
          tx.mutate.memberAgentConversationParticipant.insert({
            id: participantId ?? createId(),
            memberId,
            conversationId,
            lastParticipatedAt: now,
            createdAt: now,
            updatedAt: now,
          }),
      });

      const existingMessage = yield* tx
        .run(builder.memberAgentConversationUserMessage.where("id", "=", userMessage.id).one())
        .pipe(Effect.map(Option.fromNullable));

      yield* Option.match(existingMessage, {
        onNone: () =>
          tx.mutate.memberAgentConversationUserMessage.insert({
            id: userMessage.id,
            conversationId,
            authorId: memberId,
            content: userMessage.content,
            schemaVersion: AGENT_MESSAGE_SCHEMA_VERSION,
            createdAt: now,
            updatedAt: now,
          }),
        onSome: (message) =>
          Effect.succeed(message).pipe(
            Effect.filterOrFail(
              (existing) => existing.conversationId === conversationId,
              () =>
                new NotAllowedException({
                  message: "This message belongs to another conversation.",
                }),
            ),
            Effect.asVoid,
          ),
      });

      const lastEvent = yield* tx
        .run(
          builder.memberAgentConversationEvent
            .where("conversationId", "=", conversationId)
            .orderBy("sortPath", "desc")
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      const userSortPath = clampSortPath({
        candidate: eventId,
        lastSortPath: Option.match(lastEvent, {
          onNone: () => null,
          onSome: ({ sortPath }) => sortPath,
        }),
        nowMs: now,
      });

      yield* tx.mutate.memberAgentConversationEvent.upsert({
        id: eventId,
        conversationId,
        sortPath: userSortPath,
        userMessageId: userMessage.id,
      });

      yield* tx
        .run(
          builder.memberAgentConversationAssistantMessage
            .where("id", "=", assistantMessageId)
            .one(),
        )
        .pipe(
          Effect.map(Option.fromNullable),
          Effect.filterOrFail(
            Option.match({
              onNone: () => true,
              onSome: (existing) => existing.conversationId === conversationId,
            }),
            () =>
              new NotAllowedException({
                message: "This message belongs to another conversation.",
              }),
          ),
        );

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

      yield* tx
        .run(builder.memberAgentConversationEvent.where("id", "=", assistantEventId).one())
        .pipe(
          Effect.map(Option.fromNullable),
          Effect.filterOrFail(
            Option.match({
              onNone: () => true,
              onSome: (existing) => existing.conversationId === conversationId,
            }),
            () =>
              new NotAllowedException({
                message: "This event belongs to another conversation.",
              }),
          ),
        );

      yield* tx.mutate.memberAgentConversationEvent.upsert({
        id: assistantEventId,
        conversationId,
        sortPath: clampSortPath({
          candidate: assistantEventId,
          lastSortPath: userSortPath,
          nowMs: now,
        }),
        assistantMessageId,
      });

      const mutex = redis.synchronizedMutex(conversationId);
      const unlockId = createId();

      yield* mutex.unsafeLock.pipe(
        Effect.mapError(
          () =>
            new GenerationInProgressException({
              message: "A generation is already running for this conversation.",
            }),
        ),
      );

      yield* mutex.passLock(unlockId).pipe(Effect.onError(() => mutex.unlock.pipe(Effect.ignore)));

      yield* defer(
        scheduleJob("run-generation", {
          idempotencyKey: streamId,
          payload: {
            memberId,
            newUiMessage: {
              id: userMessage.id,
              role: "user" as const,
              parts: [{ type: "data-userContent" as const, data: userMessage.content }],
            },
            chatId: conversationId,
            modelProvider,
            modelId,
            streamId,
            eventId,
            reasoningEffort,
            unlockId,
            assistantMessageId,
            assistantEventId,
          },
        }).pipe(
          Effect.catchAll((error) =>
            Effect.gen(function* () {
              const db = yield* PrismaService;

              yield* Effect.logError("Failed to schedule the run-generation job", error);
              yield* db.memberAgentConversation.updateMany({
                where: { id: conversationId, ongoingStreamId: null },
                data: { generationRequestedAt: null, hasError: true },
              });
              yield* redis
                .synchronizedMutex(conversationId, { unlockId })
                .unlock.pipe(Effect.ignore);
            }),
          ),
        ),
      );
    }),
  ),
  regenerateAssistantMessage: defineServerEffectMutator(
    Schema.Struct({
      conversationId: Cuid2Schema,
      assistantMessageId: Cuid2Schema,
    }),
    Effect.fn("ai.regenerateAssistantMessage.server")(function* ({ args, ctx }) {
      const analytics = yield* AnalyticsService;

      yield* aiClientMutators.regenerateAssistantMessage.effect({ args, ctx });

      const session = analytics.sessionFromCtx(ctx);

      yield* defer(
        session.capture("agent_message_regenerated", {
          conversation_id: args.conversationId,
          message_id: args.assistantMessageId,
        }),
      );
    }),
  ),
  editUserMessage: defineServerEffectMutator(
    Schema.Struct({
      conversationId: Cuid2Schema,
      userMessageId: Cuid2Schema,
      content: TiptapContentSchema,
    }),
    Effect.fn("ai.editUserMessage.server")(function* ({ args, ctx }) {
      const analytics = yield* AnalyticsService;

      yield* aiClientMutators.editUserMessage.effect({ args, ctx });

      const session = analytics.sessionFromCtx(ctx);

      yield* defer(
        session.capture("agent_message_edited", {
          conversation_id: args.conversationId,
          message_id: args.userMessageId,
        }),
      );
    }),
  ),
  setMessageFeedback: defineServerEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      assistantMessageId: Cuid2Schema,
      rating: AgentMessageFeedbackRating,
      reason: Schema.NullOr(Schema.Trim.pipe(Schema.nonEmptyString())),
    }),
    Effect.fn("ai.setMessageFeedback.server")(function* ({ args, ctx }) {
      const analytics = yield* AnalyticsService;
      const tx = yield* TransactionService;

      yield* aiClientMutators.setMessageFeedback.effect({ args, ctx });

      const { conversationId } = yield* tx
        .run(
          builder.memberAgentConversationEvent
            .where("assistantMessageId", "=", args.assistantMessageId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      const session = analytics.sessionFromCtx(ctx);

      yield* defer(
        session.capture("agent_message_feedback", {
          conversation_id: conversationId,
          message_id: args.assistantMessageId,
          rating: args.rating,
          ...(args.reason === null ? {} : { reason: args.reason }),
        }),
      );
    }),
  ),
  clearMessageFeedback: defineServerEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
    }),
    Effect.fn("ai.clearMessageFeedback.server")(function* ({ args, ctx }) {
      const analytics = yield* AnalyticsService;
      const tx = yield* TransactionService;

      const feedback = yield* tx
        .run(builder.memberAgentConversationMessageFeedback.where("id", "=", args.id).one())
        .pipe(Effect.andThen(Option.fromNullable));

      const { conversationId } = yield* tx
        .run(
          builder.memberAgentConversationEvent
            .where("assistantMessageId", "=", feedback.assistantMessageId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      yield* aiClientMutators.clearMessageFeedback.effect({ args, ctx });

      const session = analytics.sessionFromCtx(ctx);

      yield* defer(
        session.capture("agent_message_feedback_cleared", {
          conversation_id: conversationId,
          message_id: feedback.assistantMessageId,
        }),
      );
    }),
  ),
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
