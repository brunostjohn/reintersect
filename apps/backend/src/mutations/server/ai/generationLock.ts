import { createId } from "@paralleldrive/cuid2";
import { RedisClientService } from "@reintersect/effect/services";
import { GenerationInProgressException } from "@reintersect/zero/effect/errors";
import { Effect, Schedule } from "effect";

export const GENERATION_LOCK_RETRY_SCHEDULE = Schedule.spaced("250 millis").pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(20)),
);

export const acquireGenerationLock = Effect.fn("ai.generation.acquireLock")(function* (
  conversationId: string,
) {
  const redis = yield* RedisClientService;
  const mutex = redis.synchronizedMutex(conversationId);
  const unlockId = createId();

  yield* mutex.unsafeLock.pipe(
    Effect.retry({
      schedule: GENERATION_LOCK_RETRY_SCHEDULE,
      while: (error) => error._tag === "MutexLockAlreadyHeldError",
    }),
    Effect.mapError(
      () =>
        new GenerationInProgressException({
          message: "A generation is already running for this conversation.",
        }),
    ),
  );

  yield* mutex.passLock(unlockId).pipe(Effect.onError(() => mutex.unlock.pipe(Effect.ignore)));

  return unlockId;
});
