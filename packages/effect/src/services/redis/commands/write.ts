import type { RedisError } from "#errors/index";
import type {
  RedisConnections,
  RedisSetBytesOptions,
  RedisSetOptions,
} from "#services/redis/types";
import { Duration, Effect, Match, Option, Predicate } from "effect";
import { withRuntimeFallback } from "#services/redis/commands/runtimeFallback";
import { redisDeleteError, redisSetError } from "#services/redis/errors";

const serializeRedisValue = Effect.fn("RedisClientService.serializeValue")(function* (
  value: object,
) {
  const serialized = yield* Effect.try({
    try: () => JSON.stringify(value),
    catch: (error) => redisSetError("Failed to serialize a Redis value.", error),
  });

  return yield* Option.fromNullable(serialized).pipe(
    Option.match({
      onNone: () =>
        Effect.fail(
          redisSetError("Failed to serialize a Redis value.", "JSON.stringify returned undefined."),
        ),
      onSome: Effect.succeed,
    }),
  );
});

const resolveRedisValue = Effect.fn("RedisClientService.resolveValue")((value: string | object) =>
  Match.value(value).pipe(
    Match.when(Predicate.isString, (stringValue) => Effect.succeed(stringValue)),
    Match.orElse(serializeRedisValue),
  ),
);

export const makeRedisWriteCommands = (
  { bun, io }: RedisConnections,
  get: (key: string) => Effect.Effect<string | null, RedisError>,
) => {
  const set = Effect.fn("RedisClientService.set")(function* (
    key: string,
    value: string | object,
    options?: RedisSetOptions,
  ) {
    const { expire, get: shouldGet } = options ?? {};
    const resolvedValue = yield* resolveRedisValue(value);
    const expiration = Option.fromNullable(expire);

    yield* withRuntimeFallback({
      bun,
      io: Effect.tryPromise({
        try: () =>
          Option.match(expiration, {
            onNone: () => io.set(key, resolvedValue),
            onSome: (duration) => io.set(key, resolvedValue, "EX", Duration.toSeconds(duration)),
          }),
        catch: (error) => redisSetError("Failed to set a Redis value.", error),
      }),
      runtime: (redis) =>
        Effect.tryPromise({
          try: () =>
            Option.match(expiration, {
              onNone: () => redis.set(key, resolvedValue),
              onSome: (duration) =>
                redis.set(key, resolvedValue, "EX", Duration.toSeconds(duration)),
            }),
          catch: (error) => redisSetError("Failed to set a Redis value.", error),
        }),
    });

    return yield* Effect.if(shouldGet === true, {
      onFalse: () => Effect.succeed(true as const),
      onTrue: () => get(key),
    });
  });

  const setIfAbsent = Effect.fn("RedisClientService.setIfAbsent")(function* (
    key: string,
    value: string | object,
    ttl: Duration.Duration,
  ) {
    const resolvedValue = yield* resolveRedisValue(value);
    const seconds = Math.ceil(Duration.toSeconds(ttl));

    const outcome = yield* withRuntimeFallback({
      bun,
      io: Effect.tryPromise({
        try: () => io.set(key, resolvedValue, "EX", seconds, "NX"),
        catch: (error) => redisSetError("Failed to set a Redis value if absent.", error),
      }),
      runtime: (redis) =>
        Effect.tryPromise({
          try: () => redis.set(key, resolvedValue, "EX", String(seconds), "NX"),
          catch: (error) => redisSetError("Failed to set a Redis value if absent.", error),
        }),
    });

    return outcome === "OK";
  });

  const setBytes = Effect.fn("RedisClientService.setBytes")(function* (
    key: string,
    value: Uint8Array,
    options?: RedisSetBytesOptions,
  ) {
    const bytes = Buffer.from(value.buffer, value.byteOffset, value.byteLength);
    const expiration = Option.fromNullable(options?.expire);

    yield* Effect.tryPromise({
      try: () =>
        Option.match(expiration, {
          onNone: () => io.set(key, bytes),
          onSome: (duration) => io.set(key, bytes, "EX", Duration.toSeconds(duration)),
        }),
      catch: (error) => redisSetError("Failed to set a binary Redis value.", error),
    });
  });

  const deleteValue = Effect.fn("RedisClientService.delete")(function* (key: string) {
    return yield* withRuntimeFallback({
      bun,
      io: Effect.tryPromise({
        try: () => io.del(key),
        catch: (error) => redisDeleteError("Failed to delete a Redis value.", error),
      }),
      runtime: (redis) =>
        Effect.tryPromise({
          try: () => redis.del(key),
          catch: (error) => redisDeleteError("Failed to delete a Redis value.", error),
        }),
    });
  });

  const expire = Effect.fn("RedisClientService.expire")(function* (
    key: string,
    duration: Duration.DurationInput,
  ) {
    const seconds = Math.ceil(Duration.toSeconds(Duration.decode(duration)));

    return yield* withRuntimeFallback({
      bun,
      io: Effect.tryPromise({
        try: () => io.expire(key, seconds),
        catch: (error) => redisSetError("Failed to expire a Redis value.", error),
      }),
      runtime: (redis) =>
        Effect.tryPromise({
          try: () => redis.expire(key, seconds),
          catch: (error) => redisSetError("Failed to expire a Redis value.", error),
        }),
    }).pipe(Effect.map((applied) => applied > 0));
  });

  return { delete: deleteValue, expire, set, setBytes, setIfAbsent };
};
