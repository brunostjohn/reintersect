import type { RedisConnections, RedisScanOptions } from "@/services/redis/types";
import { Effect, Option } from "effect";
import { redisDeleteError, redisGetError, redisPingError } from "@/services/redis/errors";

export const makeRedisServerCommands = ({ bun, io }: RedisConnections) => {
  const scan = Effect.fn("RedisClientService.scan")(function* ({
    count,
    cursor,
    match,
  }: RedisScanOptions) {
    return yield* Effect.tryPromise({
      try: () => io.scan(cursor, "MATCH", match, "COUNT", count),
      catch: (error) => redisGetError("Failed to scan Redis keys.", error),
    });
  });

  const unlink = Effect.fn("RedisClientService.unlink")(function* (keys: ReadonlyArray<string>) {
    return yield* Effect.if(keys.length === 0, {
      onFalse: () =>
        Effect.tryPromise({
          try: () => io.unlink(...keys),
          catch: (error) => redisDeleteError("Failed to unlink Redis keys.", error),
        }),
      onTrue: () => Effect.succeed(0),
    });
  });

  const pingIoRedis = Effect.fn("RedisClientService.pingIoRedis")(function* () {
    return yield* Effect.tryPromise({
      try: () => io.ping(),
      catch: (error) => redisPingError("Failed to ping Redis.", error),
    });
  });

  const pingRuntimeRedis = Effect.fn("RedisClientService.pingRuntimeRedis")(function* () {
    return yield* Option.match(bun, {
      onNone: pingIoRedis,
      onSome: (redis) =>
        Effect.tryPromise({
          try: () => redis.ping(),
          catch: (error) => redisPingError("Failed to ping the runtime Redis client.", error),
        }),
    });
  });

  const ping = Effect.all([pingRuntimeRedis(), pingIoRedis()], {
    concurrency: "unbounded",
  }).pipe(Effect.withSpan("RedisClientService.ping"));

  return { ping, scan, unlink };
};
