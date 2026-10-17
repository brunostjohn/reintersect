import type { ChainableCommander, Cluster, Redis } from "ioredis";
import { RedisError, RedisGenericCause } from "@reintersect/effect/errors";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Clock, Duration, Effect } from "effect";

export const tryRedis = Effect.fn(function* <T>(fn: (redis: Redis | Cluster) => Promise<T>) {
  const redis = yield* RedisClientService;

  return yield* Effect.tryPromise({
    try: async () => await fn(redis.getConnection),
    catch: (error) =>
      new RedisError({
        cause: new RedisGenericCause({ message: "Redis operation failed", originalError: error }),
      }),
  });
});

export const tryPipeline = <Ret>(
  fn: (txn: ChainableCommander) => Promise<Ret>,
  txn: ChainableCommander,
) =>
  Effect.tryPromise({
    try: async () => await fn(txn),
    catch: (error) =>
      new RedisError({
        cause: new RedisGenericCause({
          message: "Redis pipeline operation failed",
          originalError: error,
        }),
      }),
  });

/** Prune expired instances from a presence ZSET, then return the live instance ids. */
export const readLivePresenceInstances = Effect.fn("notifications.readLivePresenceInstances")(
  function* (key: string, ttl: Duration.Duration) {
    const now = yield* Clock.currentTimeMillis;
    const cutoff = now - Duration.toMillis(ttl);

    return yield* tryRedis(async (redis) => {
      await redis.zremrangebyscore(key, "-inf", cutoff);
      return await redis.zrange(key, 0, -1);
    });
  },
);
