import type { RedisClient as BunRedisClient } from "bun";
import type { RedisConnections } from "./types";
import { Effect, Option } from "effect";
import Redis from "ioredis";
import { isBunRuntime } from "#utils/isBunRuntime";
import { redisConnectionError } from "./errors";

export const RUNTIME_REDIS_MAX_RETRIES = 100;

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

const makeBunRedis = Effect.fn("RedisClientService.makeBunRedis")(function* (url: string) {
  const { RedisClient } = yield* Effect.tryPromise({
    try: () => import("bun"),
    catch: (error) => redisConnectionError("Failed to load the Bun Redis client.", error),
  });

  return yield* Effect.try({
    try: () => new RedisClient(url, { maxRetries: RUNTIME_REDIS_MAX_RETRIES }),
    catch: (error) => redisConnectionError("Failed to create the Bun Redis connection.", error),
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

const closeBunRedis = Effect.fn("RedisClientService.closeBunRedis")(function* (
  redis: BunRedisClient,
) {
  yield* Effect.try({
    try: () => redis.close(),
    catch: (error) => redisConnectionError("Failed to close the Bun Redis connection.", error),
  }).pipe(
    Effect.catchTag("RedisError", () =>
      Effect.logError("Failed to close the Bun Redis connection.", {
        operation: "redis-close-bun",
        status: "failed",
      }),
    ),
  );
});

export const makeRedisConnections = Effect.fn("RedisClientService.makeConnections")(function* (
  url: string,
) {
  const io = yield* Effect.acquireRelease(makeIoRedis(url), closeIoRedis);

  const bun = yield* Effect.if(isBunRuntime(), {
    onFalse: () => Effect.succeed(Option.none()),
    onTrue: () =>
      Effect.acquireRelease(makeBunRedis(url), closeBunRedis).pipe(Effect.map(Option.some)),
  });

  return { bun, io } satisfies RedisConnections;
});
