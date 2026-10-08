import type { RedisConnections } from "#services/redis/types";
import { Effect, Option } from "effect";
import { withRuntimeFallback } from "#services/redis/commands/runtimeFallback";
import { redisGetError, redisHasError } from "#services/redis/errors";

export const makeRedisReadCommands = ({ bun, io }: RedisConnections) => {
  const has = Effect.fn("RedisClientService.has")(function* (key: string) {
    return yield* withRuntimeFallback({
      bun,
      io: Effect.tryPromise({
        try: () => io.exists(key),
        catch: (error) => redisHasError("Failed to check whether a Redis key exists.", error),
      }).pipe(Effect.map((value) => value > 0)),
      runtime: (redis) =>
        Effect.tryPromise({
          try: () => redis.exists(key),
          catch: (error) => redisHasError("Failed to check whether a Redis key exists.", error),
        }),
    });
  });

  const get = Effect.fn("RedisClientService.get")(function* (key: string) {
    return yield* withRuntimeFallback({
      bun,
      io: Effect.tryPromise({
        try: () => io.get(key),
        catch: (error) => redisGetError("Failed to get a Redis value.", error),
      }),
      runtime: (redis) =>
        Effect.tryPromise({
          try: () => redis.get(key),
          catch: (error) => redisGetError("Failed to get a Redis value.", error),
        }),
    });
  });

  const getAndDelete = Effect.fn("RedisClientService.getAndDelete")((key: string) =>
    Effect.tryPromise({
      try: () => io.getdel(key),
      catch: (error) => redisGetError("Failed to take a Redis value.", error),
    }),
  );

  const getBytes = Effect.fn("RedisClientService.getBytes")(function* (key: string) {
    const value = yield* Effect.tryPromise({
      try: () => io.getBuffer(key),
      catch: (error) => redisGetError("Failed to get a binary Redis value.", error),
    });

    return Option.fromNullable(value).pipe(
      Option.match({
        onNone: () => null,
        onSome: (bytes) => Uint8Array.from(bytes),
      }),
    );
  });

  return { get, getAndDelete, getBytes, has };
};
