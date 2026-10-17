import { PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Clock, Effect, Option } from "effect";

export type GenerationCancelOutcome = "interrupted" | "queued-cancelled" | "idle";

const interruptStream = Effect.fn("chat.cancel.interruptStream")(function* (streamId: string) {
  const redis = yield* RedisClientService;

  yield* redis.synchronizedFiberInterrupt(streamId).interrupt.pipe(
    Effect.tapErrorCause((cause) => Effect.logError("Failed to interrupt generation fiber", cause)),
    Effect.ignore,
  );

  return "interrupted" as const;
});

const interruptLateStream = Effect.fn("chat.cancel.interruptLateStream")(function* (
  conversationId: string,
) {
  const db = yield* PrismaService;

  const streamId = yield* db.memberAgentConversation
    .findUnique({ where: { id: conversationId }, select: { ongoingStreamId: true } })
    .pipe(
      Effect.map(Option.fromNullable),
      Effect.map(Option.flatMapNullable((row) => row.ongoingStreamId)),
    );

  return yield* Option.match(streamId, {
    onNone: () => Effect.succeed("idle" as const),
    onSome: interruptStream,
  });
});

const releaseQueuedRun = Effect.fn("chat.cancel.releaseQueuedRun")(function* (
  conversationId: string,
) {
  const db = yield* PrismaService;
  const redis = yield* RedisClientService;

  yield* db.memberAgentConversationQueuedMessage.updateMany({
    where: { conversationId, status: "Claimed" },
    data: { status: "Pending", claimId: null, claimedAt: null },
  });

  yield* redis.synchronizedMutex(conversationId).forceRelease.pipe(Effect.ignore);
});

const cancelGeneration = Effect.fn("chat.cancel.generation")(function* (conversationId: string) {
  const db = yield* PrismaService;

  const lifecycle = yield* db.memberAgentConversation
    .findUnique({
      where: { id: conversationId },
      select: { generationRequestedAt: true, ongoingStreamId: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(lifecycle)) return "idle" as const;

  const { generationRequestedAt, ongoingStreamId } = lifecycle.value;

  if (ongoingStreamId !== null) return yield* interruptStream(ongoingStreamId);
  if (generationRequestedAt === null) return "idle" as const;

  const now = yield* Clock.currentTimeMillis;

  const cancelled = yield* db.memberAgentConversation.updateMany({
    where: { id: conversationId, ongoingStreamId: null, generationRequestedAt },
    data: { generationRequestedAt: null, queuePausedAt: new Date(now) },
  });

  if (cancelled.count === 0) return yield* interruptLateStream(conversationId);

  yield* releaseQueuedRun(conversationId);

  return "queued-cancelled" as const;
});

export const cancelConversationGeneration = Effect.fn("chat.cancelConversationGeneration")(
  function* (conversationId: string) {
    const outcome = yield* cancelGeneration(conversationId).pipe(
      Effect.tapError((error) => Effect.logError("Failed to cancel generation", error)),
      Effect.orElseSucceed(() => "idle" as const),
    );

    yield* Effect.annotateCurrentSpan({
      "chat.cancel_outcome": outcome,
      "gen_ai.conversation.id": conversationId,
    });

    return outcome;
  },
);
