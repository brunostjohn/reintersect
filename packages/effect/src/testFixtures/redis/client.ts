import type { RedisScanOptions, RedisSetOptions } from "@/services/redis/types";
import { Array, Clock, Duration, Effect, Layer, Option, pipe } from "effect";
import { RedisClientService } from "@/services/redis";
import { makeRedisConnection } from "./connection";
import { redisFixtureSetError } from "./errors";
import { RedisFixtureStateService } from "./state";
import {
  deliverRedisMessage,
  makeRedisBufferSubscription,
  makeRedisStringSubscription,
} from "./subscriptions";
import { makeRedisValueStore, storedRedisValueToString } from "./values";

const serializeRedisValue = Effect.fn("redis.fixture.serializeValue")(function* (
  value: string | object,
) {
  if (typeof value === "string") return value;
  const serialized = yield* Effect.try({
    try: () => JSON.stringify(value),
    catch: (error) => redisFixtureSetError("Failed to serialize a Redis value.", error),
  });
  return yield* Option.fromNullable(serialized).pipe(
    Option.match({
      onNone: () =>
        Effect.fail(
          redisFixtureSetError(
            "Failed to serialize a Redis value.",
            "JSON.stringify returned undefined.",
          ),
        ),
      onSome: Effect.succeed,
    }),
  );
});

export const RedisClientTestLayer = Layer.effect(
  RedisClientService,
  Effect.gen(function* () {
    const state = yield* RedisFixtureStateService;

    const values = makeRedisValueStore(state);
    const deliver = (channel: string, message: string) =>
      deliverRedisMessage(state, channel, message);
    const connection = makeRedisConnection({ deliver, state, values });
    const has = Effect.fn("redis.fixture.has")(function* (key: string) {
      const now = yield* Clock.currentTimeMillis;
      return values.read({ key, now }) !== undefined;
    });
    const get = Effect.fn("redis.fixture.get")(function* (key: string) {
      const now = yield* Clock.currentTimeMillis;
      const stored = values.read({ key, now });
      return stored === undefined ? null : storedRedisValueToString(stored.value);
    });
    const getBytes = Effect.fn("redis.fixture.getBytes")(function* (key: string) {
      const now = yield* Clock.currentTimeMillis;
      const stored = values.read({ key, now });
      if (stored === undefined) return null;
      return typeof stored.value === "string"
        ? Uint8Array.from(Buffer.from(stored.value))
        : Uint8Array.from(stored.value);
    });
    const set = Effect.fn("redis.fixture.set")(function* (
      key: string,
      value: string | object,
      options?: RedisSetOptions,
    ) {
      const serialized = yield* serializeRedisValue(value);
      const now = yield* Clock.currentTimeMillis;
      const ttlSeconds =
        options?.expire === undefined ? undefined : Duration.toSeconds(options.expire);
      values.write({ key, now, ttlSeconds, value: serialized });
      return yield* Effect.if(options?.get === true, {
        onFalse: () => Effect.succeed(true as const),
        onTrue: () => get(key),
      });
    });
    const setBytes = Effect.fn("redis.fixture.setBytes")(function* (
      key: string,
      value: Uint8Array,
    ) {
      const now = yield* Clock.currentTimeMillis;
      values.write({ key, now, value });
    });
    const deleteValue = Effect.fn("redis.fixture.delete")((key: string) =>
      Effect.sync(() => {
        state.expirations.delete(key);
        return state.store.delete(key) ? 1 : 0;
      }),
    );
    const scan = Effect.fn("redis.fixture.scan")(({ match }: RedisScanOptions) =>
      Effect.sync(() => {
        const prefix = match.endsWith("*") ? match.substring(0, match.length - 1) : match;
        const keys = pipe(
          state.store.keys(),
          Array.fromIterable,
          Array.filter((key) => key.startsWith(prefix)),
        );
        return ["0", keys] satisfies [string, string[]];
      }),
    );
    const unlink = Effect.fn("redis.fixture.unlink")((keys: ReadonlyArray<string>) =>
      Effect.sync(() =>
        Array.reduce(keys, 0, (removed, key) => {
          state.expirations.delete(key);
          return state.store.delete(key) ? removed + 1 : removed;
        }),
      ),
    );
    const subscribe = Effect.fn("redis.fixture.subscribe")((channel: string) =>
      makeRedisStringSubscription(state, channel),
    );
    const subscribeBuffer = Effect.fn("redis.fixture.subscribeBuffer")((channel: string) =>
      makeRedisBufferSubscription(state, channel),
    );

    return {
      _tag: "@reintersect/backend/redis/RedisClientService" as const,
      delete: deleteValue,
      get,
      getBytes,
      getConnection: connection,
      has,
      ping: Effect.succeed(["PONG", "PONG"] satisfies ["PONG", "PONG"]),
      scan,
      set,
      setBytes,
      subscribe,
      subscribeBuffer,
      unlink,
    };
  }),
);
