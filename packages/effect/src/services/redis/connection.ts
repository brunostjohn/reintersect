import type { RedisConnections } from "./types";
import { Effect, Option } from "effect";
import Redis from "ioredis";
import { redisConnectionError } from "./errors";

const makeIoRedis = Effect.fn("RedisClientService.makeIoRedis")(function* (url: string) {
  return yield* Effect.try({
    try: () =>
      new Redis(url, {
        maxRetriesPerRequest: null,
        showFriendlyErrorStack: true,
      }),
    catch: (error) => redisConnectionError("Failed to create the Redis connection.", error),
  });
});

const closeIoRedis = Effect.fn("RedisClientService.closeIoRedis")(function* (redis: Redis) {
  yield* Effect.tryPromise({
    try: () => redis.quit(),
    catch: (error) => redisConnectionError("Failed to close the Redis connection.", error),
  }).pipe(
    Effect.catchTag("RedisError", () =>
      Effect.logError("Failed to close the Redis connection.", {
        operation: "redis-close",
        status: "failed",
      }),
    ),
  );
});

export const makeRedisConnections = Effect.fn("RedisClientService.makeConnections")(function* (
  url: string,
) {
  const io = yield* Effect.acquireRelease(makeIoRedis(url), closeIoRedis);

  return { bun: Option.none(), io } satisfies RedisConnections;
});
