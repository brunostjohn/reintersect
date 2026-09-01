import type { AgentUIMessage } from "#exports/ai/index";
import { PrismaService } from "@reintersect/database";
import {
  Cuid2Schema,
  ModelProviderSchema,
  ReasoningEffort,
  UlidSchema,
  ValidUIMessage,
} from "@reintersect/effect/schema";
import {
  AiObservability,
  publishGenerationTrace,
  RedisClientService,
  UserModelCredentials,
} from "@reintersect/effect/services";
import { Cause, Clock, Config, Duration, Effect, Exit, Fiber, Option, Schema } from "effect";
import { ClientToolResultSchema } from "#ai/clientTools/index";
import {
  agentTurnInput,
  agentTurnTraceInit,
  createTitle,
  preparePromptsAndUserData,
  runAgent,
  upsertChatAndGetMessages,
  validateOptions,
} from "#ai/index";
import { Notifications } from "#exports/services/notifications";
import { createJob } from "#lib/jobs/index";
import { deleteNotificationsByDeleteKeyForAllMembers } from "#lib/notifications/cleanup";
import { NotificationKeys } from "#notifications/utils";

const AGENT_ATTENTION_NOTIFICATION_DELAY = Config.duration(
  "AGENT_ATTENTION_NOTIFICATION_DELAY",
).pipe(Config.withDefault(Duration.seconds(30)));

const POSTHOG_SESSION_ID_MAX_LENGTH = 128;

export const RunGeneration = createJob({
  id: "run-generation",
  payload: Schema.Struct({
    memberId: Schema.String,
    newUiMessage: Schema.optional(ValidUIMessage<AgentUIMessage>()),
    chatId: Schema.String,
    modelProvider: ModelProviderSchema,
    modelId: Schema.String,
    streamId: Schema.String,
    eventId: Schema.optional(UlidSchema),
    reasoningEffort: Schema.optional(ReasoningEffort),
    unlockId: Schema.String,
    assistantMessageId: Schema.optional(Cuid2Schema),
    assistantEventId: Schema.optional(UlidSchema),
    clientToolResult: Schema.optional(ClientToolResultSchema),
    posthogSessionId: Schema.optional(
      Schema.String.pipe(Schema.maxLength(POSTHOG_SESSION_ID_MAX_LENGTH)),
    ),
  }),
  run: Effect.fn("jobs.runGeneration")(function* ({
    memberId,
    newUiMessage,
    modelProvider,
    chatId,
    modelId,
    streamId,
    eventId,
    reasoningEffort,
    unlockId,
    assistantMessageId,
    clientToolResult,
    posthogSessionId,
  }) {
    const db = yield* PrismaService;
    const redis = yield* RedisClientService;
    const notify = yield* Notifications;
    const observability = yield* AiObservability;

    yield* Effect.annotateCurrentSpan({
      "chat.stream_id": streamId,
      "gen_ai.conversation.id": chatId,
      "gen_ai.operation.name": "invoke_agent",
      "gen_ai.provider.name": modelProvider,
      "gen_ai.request.model": modelId,
    });

    const mutex = redis.synchronizedMutex(chatId, { unlockId });

    yield* mutex.adopt.pipe(
      Effect.catchTag("MutexLockNotOwnedError", () => mutex.awaitLock),
      Effect.tapError(() =>
        db.memberAgentConversation
          .updateMany({
            where: {
              id: chatId,
              OR: [
                { ongoingStreamId: streamId },
                { ongoingStreamId: null, generationRequestedAt: { not: null } },
              ],
            },
            data: { ongoingStreamId: null, generationRequestedAt: null, hasError: true },
          })
          .pipe(
            Effect.catchAllCause((cause) =>
              Effect.logError("Failed to clear the generation state after losing the lock", cause),
            ),
          ),
      ),
    );

    yield* Effect.addFinalizer((exit) =>
      Effect.gen(function* () {
        const failed = Exit.isFailure(exit) && !Cause.isInterruptedOnly(exit.cause);

        if (!failed) return;

        yield* db.memberAgentConversation.updateMany({
          where: { id: chatId, ongoingStreamId: null },
          data: { generationRequestedAt: null, hasError: true },
        });
      }).pipe(
        Effect.catchAllCause((cause) =>
          Effect.logError("Failed to clear the pending generation marker", cause),
        ),
      ),
    );

    yield* deleteNotificationsByDeleteKeyForAllMembers(
      NotificationKeys.agentConversation(chatId),
    ).pipe(
      Effect.catchAllCause((cause) =>
        Effect.logError("Failed to clear agent attention notifications", cause),
      ),
    );

    const { purpose } = yield* db.memberAgentConversation
      .findUnique({ where: { id: chatId }, select: { purpose: true } })
      .pipe(
        Effect.map(Option.fromNullable),
        Effect.map(Option.getOrElse(() => ({ purpose: "chat" as const }))),
      );

    const { compiledPrompt, promptRef, userData } = yield* preparePromptsAndUserData({
      chatId,
      memberId,
      purpose,
    });

    const { reasoningEffortToUse } = yield* validateOptions({
      modelProvider,
      userId: userData.userId,
      modelId,
      reasoningEffort,
    });

    const { chat, startedAt, uiMessages, modelMessages } = yield* upsertChatAndGetMessages({
      chatId,
      streamId,
      eventId,
      assistantMessageId,
      modelProvider,
      modelId,
      reasoningEffort,
      newUiMessage,
      memberId,
      organizationId: userData.orgId,
      userId: userData.userId,
      clientToolResult,
    });

    yield* publishGenerationTrace(streamId);

    yield* Effect.addFinalizer((exit) =>
      Effect.gen(function* () {
        const cancelled = Exit.isFailure(exit) && Cause.isInterruptedOnly(exit.cause);
        const failed = Exit.isFailure(exit) && !cancelled;
        const respondedAt = yield* Clock.currentTimeMillis;

        yield* db.memberAgentConversation.updateMany({
          where: { id: chatId, ongoingStreamId: streamId },
          data: {
            ongoingStreamId: null,
            generationRequestedAt: null,
            ...(failed && { hasError: true }),
            ...(!cancelled && {
              lastRespondedAt: new Date(respondedAt),
              lastRespondedById: memberId,
            }),
          },
        });

        if (cancelled) return;

        const attentionDelay = yield* AGENT_ATTENTION_NOTIFICATION_DELAY;
        yield* notify("agent-needs-attention", {
          payload: { conversationId: chatId },
          idempotencyKey: streamId,
          delay: Duration.toMillis(attentionDelay),
        });
        yield* notify("agent-needs-attention-shared", {
          payload: { conversationId: chatId },
          idempotencyKey: streamId,
          delay: Duration.toMillis(attentionDelay),
        });
        yield* notify("agent-task-outcome", {
          payload: { conversationId: chatId },
          idempotencyKey: streamId,
        });
      }).pipe(
        Effect.catchAllCause((cause) =>
          Effect.logError("Error updating member agent conversation in finalizer", cause),
        ),
      ),
    );

    const fixtureModels = yield* UserModelCredentials.agentFixtureModelsEnabled;

    const turn = Effect.gen(function* () {
      const titleFiber = yield* createTitle({
        modelProvider,
        modelId,
        uiMessages,
        userId: userData.userId,
        chatId,
      }).pipe(
        Effect.when(
          () =>
            purpose === "chat" &&
            (uiMessages.length <= 1 ||
              !chat?.title ||
              (!!chat?.title && chat.title === "New Chat")),
        ),
        Effect.catchAll((error) =>
          Effect.logError("Failed to generate a conversation title", {
            errorTag: error._tag,
            causeTag: error._tag === "AiGenerationError" ? error.cause._tag : undefined,
          }),
        ),
        Effect.as(undefined),
        Effect.fork,
      );

      const agentFiber = yield* runAgent({
        modelProvider,
        modelId,
        memberId,
        orgId: userData.orgId,
        userId: userData.userId,
        chatId,
        purpose,
        uiMessages,
        modelMessages,
        compiledPrompt,
        promptRef,
        reasoningEffortToUse,
        streamId,
        assistantMessageId,
        startedAt,
      }).pipe(Effect.as(undefined), Effect.fork);

      const interrupt = redis.synchronizedFiberInterrupt(streamId);

      yield* interrupt.attachFiber(agentFiber);

      yield* Effect.all([Fiber.join(agentFiber), Fiber.join(titleFiber)], {
        concurrency: "unbounded",
      });
    });

    yield* turn.pipe(
      observability.withTrace(
        agentTurnTraceInit({
          streamId,
          chatId,
          purpose,
          assistantMessageId,
          userData,
          modelProvider,
          modelId,
          reasoningEffort: reasoningEffortToUse,
          promptRef,
          replaySessionId: posthogSessionId,
          enabled: !(fixtureModels && UserModelCredentials.isFixtureModelId(modelId)),
          startedAt,
          input: agentTurnInput(newUiMessage, clientToolResult),
        }),
      ),
    );
  }, Effect.scoped),
});
