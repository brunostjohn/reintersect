import type { ConversationType } from "@reintersect/database";
import { createId } from "@paralleldrive/cuid2";
import { GenericError } from "@reintersect/effect/errors";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { acquireGenerationLock } from "@reintersect/zero/server";
import { Effect } from "effect";

const LOCK_FAILED = "Failed to lock mutex";

const PASS_FAILED = "Failed to pass lock";

const lockWithoutWaiting = Effect.fn("chat.lockGeneration.withoutWaiting")(function* (
  conversationId: string,
) {
  const redis = yield* RedisClientService;

  const mutex = redis.synchronizedMutex(conversationId);
  const unlockId = createId();

  yield* mutex.unsafeLock.pipe(
    Effect.tapError((error) => Effect.logError("Failed to lock mutex", error)),
    Effect.mapError(() => new GenericError({ message: LOCK_FAILED })),
  );

  yield* mutex.passLock(unlockId).pipe(
    Effect.onError(() => mutex.unlock.pipe(Effect.ignore)),
    Effect.tapError((error) => Effect.logError("Failed to pass lock", error)),
    Effect.mapError(() => new GenericError({ message: PASS_FAILED })),
  );

  return unlockId;
});

const lockAfterPreviousRun = (conversationId: string) =>
  acquireGenerationLock(conversationId).pipe(
    Effect.tapError((error) => Effect.logError("Failed to lock mutex", error)),
    Effect.catchTags({
      GenerationInProgressException: ({ message }) => new GenericError({ message }),
      MutexLockNotOwnedError: () => new GenericError({ message: LOCK_FAILED }),
      RedisError: () => new GenericError({ message: LOCK_FAILED }),
      ParseError: () => new GenericError({ message: LOCK_FAILED }),
    }),
  );

export interface LockChatGenerationOptions {
  readonly conversationId: string;
  readonly conversationType: ConversationType;
}

export const lockChatGeneration = ({
  conversationId,
  conversationType,
}: LockChatGenerationOptions) =>
  Effect.if(conversationType === "reintersect", {
    onTrue: () => lockWithoutWaiting(conversationId),
    onFalse: () => lockAfterPreviousRun(conversationId),
  });
