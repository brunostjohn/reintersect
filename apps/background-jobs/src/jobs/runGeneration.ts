import type { AgentUIMessage } from "#exports/ai/index";
import { PrismaService } from "@reintersect/database";
import { NotAllowedError } from "@reintersect/effect/errors";
import {
  Cuid2Schema,
  ModelProviderSchema,
  ReasoningEffort,
  UlidSchema,
  ValidUIMessage,
} from "@reintersect/effect/schema";
import { FeatureFlagsService, RedisClientService } from "@reintersect/effect/services";
import { Cause, Clock, Duration, Effect, Exit, Fiber, Schema } from "effect";
import { ClientToolResultSchema } from "#ai/clientTools/index";
import {
  createTitle,
  preparePromptsAndUserData,
  runAgent,
  upsertChatAndGetMessages,
  validateOptions,
} from "#ai/index";
import { Notifications } from "#exports/services/notifications";
import { createJob } from "#lib/jobs/index";
import { deleteNotificationsByDeleteKey } from "#lib/notifications/util";
import { NotificationKeys } from "#notifications/utils";

const AGENT_ATTENTION_NOTIFICATION_DELAY = Duration.seconds(30);

export const RunGeneration = createJob({
  id: "run-generation",
  payload: Schema.Struct({
    memberId: Schema.String,
    newUiMessage: ValidUIMessage<AgentUIMessage>(),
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
  }) {
    const db = yield* PrismaService;
    const redis = yield* RedisClientService;
    const notify = yield* Notifications;

    const mutex = redis.synchronizedMutex(chatId, { unlockId });

    yield* mutex.adopt.pipe(
      Effect.catchTag("MutexLockNotOwnedError", () => mutex.awaitLock),
      Effect.tapError(() =>
        db.memberAgentConversation
          .updateMany({
            where: {
              id: chatId,
              memberId,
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
          where: { id: chatId, memberId, ongoingStreamId: null },
          data: { generationRequestedAt: null, hasError: true },
        });
      }).pipe(
        Effect.catchAllCause((cause) =>
          Effect.logError("Failed to clear the pending generation marker", cause),
        ),
      ),
    );

    const { compiledPrompt, userData } = yield* preparePromptsAndUserData({
      memberId,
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
      clientToolResult,
    });

    yield* Effect.addFinalizer((exit) =>
      Effect.gen(function* () {
        const cancelled = Exit.isFailure(exit) && Cause.isInterruptedOnly(exit.cause);
        const failed = Exit.isFailure(exit) && !cancelled;
        const respondedAt = yield* Clock.currentTimeMillis;

        yield* db.memberAgentConversation.updateMany({
          where: { id: chatId, memberId, ongoingStreamId: streamId },
          data: {
            ongoingStreamId: null,
            generationRequestedAt: null,
            ...(failed && { hasError: true }),
            ...(!cancelled && { lastRespondedAt: new Date(respondedAt) }),
          },
        });

        if (cancelled) return;

        yield* notify("agent-needs-attention", {
          payload: { conversationId: chatId },
          idempotencyKey: streamId,
          delay: Duration.toMillis(AGENT_ATTENTION_NOTIFICATION_DELAY),
        });
      }).pipe(
        Effect.catchAllCause((cause) =>
          Effect.logError("Error updating member agent conversation in finalizer", cause),
        ),
      ),
    );

    const agentsEnabled = yield* FeatureFlagsService.isEnabled({
      flag: "agents",
      distinctId: userData.userId,
      orgId: userData.orgId,
    });

    if (!agentsEnabled) {
      return yield* new NotAllowedError({ message: "Agents are not enabled for this member" });
    }

    yield* deleteNotificationsByDeleteKey(NotificationKeys.agentConversation(chatId)).pipe(
      Effect.catchAllCause((cause) =>
        Effect.logError("Failed to clear agent attention notifications", cause),
      ),
    );

    const titleFiber = yield* createTitle({
      modelProvider,
      modelId,
      uiMessages,
      userId: userData.userId,
      chatId,
    }).pipe(
      Effect.when(
        () =>
          uiMessages.length <= 1 || !chat?.title || (!!chat?.title && chat.title === "New Chat"),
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
      uiMessages,
      modelMessages,
      compiledPrompt,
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
  }, Effect.scoped),
});
