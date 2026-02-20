import { Layer, Effect, Option } from "effect";
import { KeyValueStore } from "@effect/platform";
import { RedisClientService } from "./redis";
import { SystemError } from "@effect/platform/Error";

export const RedisKeyValueStoreLayer = Layer.effect(
  KeyValueStore.KeyValueStore,
  Effect.gen(function* () {
    const redisClient = yield* RedisClientService;

    return KeyValueStore.make({
      get: Effect.fn("redisKeyValueStore.get")(function* (key) {
        const connection = redisClient.getBunConnection;
        const value = yield* Effect.tryPromise({
          try: async () => await connection.get(key),
          catch: (error) =>
            new SystemError({
              reason: "Unknown",
              module: "KeyValueStore",
              method: "get",
              cause: error,
            }),
        }).pipe(Effect.map(Option.fromNullable));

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
        const connection = redisClient.getBunConnection;
        yield* Effect.tryPromise({
          try: async () =>
            typeof value === "string"
              ? await connection.set(key, value)
              : await connection.set(key, Buffer.from(value), "GET"),
          catch: (error) =>
            new SystemError({
              reason: "Unknown",
              module: "KeyValueStore",
              method: "set",
              cause: error,
            }),
        });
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
        const connection = redisClient.getBunConnection;
        const has = yield* Effect.tryPromise({
          try: async () => await connection.exists(key),
          catch: (error) =>
            new SystemError({
              reason: "Unknown",
              module: "KeyValueStore",
              method: "has",
              cause: error,
            }),
        });
        return has;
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

        return yield* Effect.tryPromise({
          try: async () => await connection.set(key, modifiedValue),
          catch: (error) =>
            new SystemError({
              reason: "Unknown",
              module: "KeyValueStore",
              method: "modify",
              cause: error,
            }),
        }).pipe(Effect.map(Option.fromNullable));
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
