import type { CreateConnectionResult } from "#ai/clientTools/createConnection.client";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { updateConversationState } from "@reintersect/database/turnState";
import { NotificationKeys } from "@reintersect/effect/schema";
import { RedisClientService } from "@reintersect/effect/services";
import { Clock, Duration, Effect, Option, Schedule } from "effect";
import { resolveClientToolCall } from "#ai/resolveClientToolCall";
import { deleteNotificationsByDeleteKeyForAllMembers } from "#lib/notifications/cleanup";
import { assertAgentWritesAllowed } from "#services/agentWriteGate";
import { GenerationScheduler } from "#services/generationScheduling";

export interface ResumeAfterConnectionOptions {
  readonly memberId: string;
  readonly chatId: string;
  readonly messageId: string;
  readonly toolCallId: string;
  readonly output: CreateConnectionResult;
}

export const resumeAfterConnection = Effect.fn("ai.createConnection.resumeAfterConnection")(
  function* ({ memberId, chatId, messageId, toolCallId, output }: ResumeAfterConnectionOptions) {
    const db = yield* PrismaService;
    const redis = yield* RedisClientService;
    const { scheduleGeneration } = yield* GenerationScheduler;

    yield* assertAgentWritesAllowed.pipe(
      Effect.retry({
        schedule: Schedule.spaced(Duration.seconds(1)).pipe(
          Schedule.jittered,
          Schedule.upTo(Duration.minutes(30)),
        ),
        while: (error) => error._tag === "AgentWritesPaused",
      }),
    );

    const conversation = yield* db.memberAgentConversation
      .findUnique({ where: { id: chatId } })
      .pipe(Effect.map(Option.fromNullable));

    const model = Option.flatMap(
      conversation,
      ({ conversationType, modelProvider, modelId, reasoningEffort }) =>
        Option.all({
          modelProvider: Option.fromNullable(modelProvider),
          modelId: Option.fromNullable(modelId),
        }).pipe(Option.map((selection) => ({ ...selection, conversationType, reasoningEffort }))),
    );

    if (Option.isNone(model)) {
      return yield* Effect.logError(
        "Cannot resume a conversation whose model selection is missing; leaving the connection prompt pending",
        { chatId, toolCallId },
      );
    }

    const mutex = redis.synchronizedMutex(chatId);

    const locked = yield* mutex.unsafeLock.pipe(
      Effect.as(true),
      Effect.catchTag("MutexLockAlreadyHeldError", () => Effect.succeed(false)),
    );

    if (!locked) {
      return yield* Effect.logInfo(
        "A generation already holds this conversation; the browser answered the connection prompt first",
        { chatId, toolCallId },
      );
    }

    yield* Effect.gen(function* () {
      const member = yield* db.member
        .findUnique({
          where: { id: memberId },
          select: { userId: true, organizationId: true },
        })
        .pipe(Effect.andThen(Option.fromNullable));
      const resolved = yield* resolveClientToolCall({
        subject: { memberId, orgId: member.organizationId, userId: member.userId },
        chatId,
        messageId,
        toolCallId,
        toolName: "createConnection",
        output,
      });

      if (Option.isNone(resolved)) {
        return yield* mutex.unlock;
      }

      yield* deleteNotificationsByDeleteKeyForAllMembers(
        NotificationKeys.agentConversation(chatId),
      ).pipe(
        Effect.catchAllCause((cause) =>
          Effect.logWarning("Failed to clear agent attention notifications after resume", {
            cause,
            chatId,
          }),
        ),
      );

      const unlockId = createId();

      yield* mutex.passLock(unlockId);

      const requestedAt = yield* Clock.currentTimeMillis;

      yield* updateConversationState({
        conversationId: chatId,
        data: { generationRequestedAt: new Date(requestedAt), generationRequestedById: memberId },
      });

      yield* scheduleGeneration({
        memberId,
        chatId,
        newUiMessage: resolved.value,
        conversationType: model.value.conversationType,
        modelProvider: model.value.modelProvider,
        modelId: model.value.modelId,
        reasoningEffort: model.value.reasoningEffort ?? undefined,
        streamId: createId(),
        unlockId,
      }).pipe(
        Effect.tapError(() =>
          Effect.logError(
            "Passed the conversation lock to a generation that failed to schedule; it stays held until the lease expires",
            { chatId, toolCallId },
          ),
        ),
      );
    }).pipe(Effect.onError(() => Effect.ignore(mutex.unlock)));
  },
);
