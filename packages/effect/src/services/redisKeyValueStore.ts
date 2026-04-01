import { KeyValueStore } from "@effect/platform";
import { SystemError } from "@effect/platform/Error";
import { Effect, Layer, Option } from "effect";
import { RedisClientService } from "@/services/redis";

export const RedisKeyValueStoreLayer = Layer.effect(
  KeyValueStore.KeyValueStore,
  Effect.gen(function* () {
    const redisClient = yield* RedisClientService;

    return KeyValueStore.make({
      get: Effect.fn("redisKeyValueStore.get")(function* (key) {
        const value = yield* redisClient.get(key).pipe(
          Effect.mapError(
            (error) =>
              new SystemError({
                reason: "Unknown",
                module: "KeyValueStore",
                method: "get",
                cause: error,
              }),
          ),
          Effect.map(Option.fromNullable),
        );

        return value;
      }),
      getUint8Array: Effect.fn("redisKeyValueStore.getUint8Array")(function* (key) {
        const connection = redisClient.getBunConnection;
        const value = yield* Effect.tryPromise({
          try: async () => await connection.getBuffer(key),
          catch: (error) =>
            new SystemError({
              reason: "Unknown",
              module: "KeyValueStore",
              method: "getUint8Array",
              cause: error,
            }),
        }).pipe(
          Effect.map(Option.fromNullable),
          Effect.map(Option.map((value) => new Uint8Array(value.buffer))),
        );

        return value;
      }),
      set: Effect.fn("redisKeyValueStore.set")(function* (key, value) {
        if (typeof value === "string") {
          return yield* redisClient.set(key, value).pipe(
            Effect.mapError(
              (error) =>
                new SystemError({
                  reason: "Unknown",
                  module: "KeyValueStore",
                  method: "set",
                  cause: error,
                }),
            ),
          );
        }

        return yield* redisClient.set(key, Buffer.from(value), { get: true }).pipe(
          Effect.mapError(
            (error) =>
              new SystemError({
                reason: "Unknown",
                module: "KeyValueStore",
                method: "set",
                cause: error,
              }),
          ),
        );
      }),
      remove: Effect.fn("redisKeyValueStore.remove")(function* (key) {
        const connection = redisClient.getBunConnection;
        yield* Effect.tryPromise({
          try: async () => await connection.del(key),
          catch: (error) =>
            new SystemError({
              reason: "Unknown",
              module: "KeyValueStore",
              method: "remove",
              cause: error,
            }),
        });
      }),
      has: Effect.fn("redisKeyValueStore.has")(function* (key) {
        return yield* redisClient.has(key).pipe(
          Effect.mapError(
            (error) =>
              new SystemError({
                reason: "Unknown",
                module: "KeyValueStore",
                method: "has",
                cause: error,
              }),
          ),
        );
      }),
      modify: Effect.fn("redisKeyValueStore.modify")(function* (key, modify) {
        const connection = redisClient.getBunConnection;
        const value = yield* Effect.tryPromise({
          try: async () => await connection.get(key),
          catch: (error) =>
            new SystemError({
              reason: "Unknown",
              module: "KeyValueStore",
              method: "modify",
              cause: error,
            }),
        }).pipe(
          Effect.andThen(Option.fromNullable),
          Effect.mapError(
            (error) =>
              new SystemError({
                reason: "Unknown",
                module: "KeyValueStore",
                method: "modify",
                cause: error,
              }),
          ),
        );
        const modifiedValue = modify(value);

        const v = yield* redisClient.set(key, modifiedValue, { get: true }).pipe(
          Effect.mapError(
            (error) =>
              new SystemError({
                reason: "Unknown",
                module: "KeyValueStore",
                method: "modify",
                cause: error,
              }),
          ),
          Effect.map((value) => value?.toString()),
          Effect.map(Option.fromNullable),
        );

        return v;
      }),
      clear: Effect.gen(function* () {
        const connection = redisClient.getConnection;
        yield* Effect.tryPromise({
          try: async () => await connection.flushall(),
          catch: (error) =>
            new SystemError({
              reason: "Unknown",
              module: "KeyValueStore",
              method: "clear",
              cause: error,
            }),
        });
      }).pipe(Effect.withSpan("redisKeyValueStore.clear")),
      size: Effect.gen(function* () {
        const connection = redisClient.getConnection;

        return yield* Effect.tryPromise({
          try: async () => await connection.dbsize(),
          catch: (error) =>
            new SystemError({
              reason: "Unknown",
              module: "KeyValueStore",
              method: "size",
              cause: error,
            }),
        });
      }).pipe(Effect.withSpan("redisKeyValueStore.size")),
    });
  }).pipe(Effect.withSpan("redisKeyValueStore.KeyValueStore")),
);
