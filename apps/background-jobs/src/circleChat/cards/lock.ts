import { RedisClientService } from "@reintersect/effect/services/redis";
import { Effect, Option, Schedule } from "effect";

export const CARD_LOCK_PREFIX = "structuring:card:";

const CARD_LOCK_RETRY = Schedule.spaced("150 millis").pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(80)),
);

export const cardLockId = (postId: string) => `${CARD_LOCK_PREFIX}${postId}`;

export const withCardLock = <A, E, R>(postId: string, effect: Effect.Effect<A, E, R>) =>
  Effect.scoped(
    Effect.gen(function* () {
      const redis = yield* RedisClientService;

      const locked = yield* redis.synchronizedMutex(cardLockId(postId)).lock.pipe(
        Effect.retry({
          schedule: CARD_LOCK_RETRY,
          while: (error) => error._tag === "MutexLockAlreadyHeldError",
        }),
        Effect.as(true),
        Effect.catchTag("MutexLockAlreadyHeldError", () => Effect.succeed(false)),
      );

      if (!locked) return Option.none<A>();

      return Option.some(yield* effect);
    }),
  );
