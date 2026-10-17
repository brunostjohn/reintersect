import { PrismaService } from "@reintersect/database";
import {
  conversationTurnState,
  conversationTurnStateSelect,
  updateConversationState,
} from "@reintersect/database/turnState";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Clock, Effect, Option } from "effect";
import { scheduleRunAbandoned } from "#circleChat/status/runs";
import { steerContextClaimId, steerInjectClaimId } from "#exports/services/messageQueue";

export interface DeadRunOptions {
  readonly conversationId: string;
  readonly nowMs: number;
  readonly streamId: string;
}

const releaseDeadRunClaims = Effect.fn("messageQueue.releaseDeadRunClaims")(function* (
  conversationId: string,
  streamId: string,
) {
  const db = yield* PrismaService;

  yield* db.memberAgentConversationQueuedMessage.updateMany({
    where: {
      conversationId,
      status: "Claimed",
      claimId: {
        in: [streamId, steerInjectClaimId(streamId), steerContextClaimId(streamId)],
      },
    },
    data: { status: "Pending", claimId: null, claimedAt: null },
  });
});

const clearDeadRun = Effect.fn("messageQueue.clearDeadRun")(function* ({
  conversationId,
  nowMs,
  streamId,
}: DeadRunOptions) {
  const cleared = yield* updateConversationState({
    conversationId,
    where: { ongoingStreamId: streamId },
    data: {
      ongoingStreamId: null,
      generationRequestedAt: null,
      hasError: true,
      queuePausedAt: new Date(nowMs),
    },
  });

  yield* releaseDeadRunClaims(conversationId, streamId).pipe(Effect.when(() => cleared === 1));
  yield* scheduleRunAbandoned({ runId: conversationId, atMs: nowMs }).pipe(
    Effect.when(() => cleared === 1),
  );

  return cleared === 1;
});

export const reapDeadStream = Effect.fn("messageQueue.reapDeadStream")(function* ({
  conversationId,
  nowMs,
  streamId,
}: DeadRunOptions) {
  const redis = yield* RedisClientService;

  const runAlive = yield* redis.synchronizedMutex(conversationId).isLocked;

  if (runAlive) return false;

  return yield* clearDeadRun({ conversationId, nowMs, streamId });
});

export const reapDeadRun = Effect.fn("messageQueue.reapDeadRun")(function* (
  conversationId: string,
) {
  const db = yield* PrismaService;

  const nowMs = yield* Clock.currentTimeMillis;
  const streamId = yield* db.memberAgentConversation
    .findUnique({ where: { id: conversationId }, select: conversationTurnStateSelect })
    .pipe(
      Effect.map((row) =>
        Option.flatMapNullable(
          Option.fromNullable(row),
          (found) => conversationTurnState(found).ongoingStreamId,
        ),
      ),
    );

  return yield* Option.match(streamId, {
    onNone: () => Effect.succeed(false),
    onSome: (ongoingStreamId) =>
      reapDeadStream({ conversationId, nowMs, streamId: ongoingStreamId }),
  });
});
