import { KeyValueStore } from "@effect/platform";
import { SystemError } from "@effect/platform/Error";
import { Array, Effect, Layer, Match, Option, Predicate } from "effect";
import { RedisClientService } from "@/services/redis";
import {
  makeRedisKeyValueStoreKey,
  REDIS_KEY_VALUE_STORE_KEY_PATTERN,
} from "@/services/redisKeyValueStore/keys";

export { makeRedisKeyValueStoreKey } from "@/services/redisKeyValueStore/keys";

const redisKeyValueStoreError = (method: string, cause: unknown) =>
  new SystemError({
    cause,
    method,
    module: "KeyValueStore",
    reason: "Unknown",
  });

const makeRedisKeyValueStore = Effect.gen(function* () {
  const redisClient = yield* RedisClientService;

  const get = Effect.fn("redisKeyValueStore.get")((key: string) =>
    redisClient.get(key).pipe(
      Effect.map(Option.fromNullable),
      Effect.catchTag("RedisError", (error) => Effect.fail(redisKeyValueStoreError("get", error))),
    ),
  );
  const getUint8Array = Effect.fn("redisKeyValueStore.getUint8Array")((key: string) =>
    redisClient.getBytes(key).pipe(
      Effect.map(Option.fromNullable),
      Effect.catchTag("RedisError", (error) =>
        Effect.fail(redisKeyValueStoreError("getUint8Array", error)),
      ),
    ),
  );
  const set = Effect.fn("redisKeyValueStore.set")((key: string, value: string | Uint8Array) =>
    Match.value(value).pipe(
      Match.when(Predicate.isString, (stringValue) =>
        redisClient.set(key, stringValue).pipe(
          Effect.asVoid,
          Effect.catchTag("RedisError", (error) =>
            Effect.fail(redisKeyValueStoreError("set", error)),
          ),
        ),
      ),
      Match.orElse((bytes) =>
        redisClient
          .setBytes(key, bytes)
          .pipe(
            Effect.catchTag("RedisError", (error) =>
              Effect.fail(redisKeyValueStoreError("set", error)),
            ),
          ),
      ),
    ),
  );
  const remove = Effect.fn("redisKeyValueStore.remove")((key: string) =>
    redisClient.delete(key).pipe(
      Effect.asVoid,
      Effect.catchTag("RedisError", (error) =>
        Effect.fail(redisKeyValueStoreError("remove", error)),
      ),
    ),
  );
  const has = Effect.fn("redisKeyValueStore.has")((key: string) =>
    redisClient
      .has(key)
      .pipe(
        Effect.catchTag("RedisError", (error) =>
          Effect.fail(redisKeyValueStoreError("has", error)),
        ),
      ),
  );
  const scan = Effect.fn("redisKeyValueStore.scan")((cursor: string) =>
    redisClient
      .scan({
        count: 100,
        cursor,
        match: REDIS_KEY_VALUE_STORE_KEY_PATTERN,
      })
      .pipe(
        Effect.catchTag("RedisError", (error) =>
          Effect.fail(redisKeyValueStoreError("scan", error)),
        ),
      ),
  );
  const allKeys = scan("0").pipe(
    Effect.flatMap(([initialCursor, initialKeys]) =>
      Effect.iterate(
        { cursor: initialCursor, keys: initialKeys },
        {
          while: (state) => state.cursor !== "0",
          body: (state) =>
            scan(state.cursor).pipe(
              Effect.map(([nextCursor, nextKeys]) => ({
                cursor: nextCursor,
                keys: Array.appendAll(state.keys, nextKeys),
              })),
            ),
        },
      ),
    ),
    Effect.map((state) => state.keys),
  );

  return KeyValueStore.make({
    clear: allKeys.pipe(
      Effect.flatMap((storedKeys) =>
        Effect.forEach(
          Array.chunksOf(storedKeys, 100),
          (batch) =>
            redisClient
              .unlink(batch)
              .pipe(
                Effect.catchTag("RedisError", (error) =>
                  Effect.fail(redisKeyValueStoreError("clear", error)),
                ),
              ),
          { discard: true },
        ),
      ),
    ),
    get: (key) => get(makeRedisKeyValueStoreKey(key)),
    getUint8Array: (key) => getUint8Array(makeRedisKeyValueStoreKey(key)),
    has: (key) => has(makeRedisKeyValueStoreKey(key)),
    remove: (key) => remove(makeRedisKeyValueStoreKey(key)),
    set: (key, value) => set(makeRedisKeyValueStoreKey(key), value),
    size: allKeys.pipe(Effect.map(Array.length)),
  });
});

export const RedisKeyValueStoreLayer = Layer.effect(
  KeyValueStore.KeyValueStore,
  makeRedisKeyValueStore.pipe(Effect.withSpan("redisKeyValueStore.KeyValueStore")),
);
