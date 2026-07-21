import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer, Option } from "effect";
import { RedisTestLayer } from "@/testFixtures/redis";
import { RedisClientService } from "./redis";
import { RedisKeyValueStoreLayer } from "./redisKeyValueStore";

const RedisKeyValueStoreTestLayer = RedisKeyValueStoreLayer.pipe(
  Layer.provideMerge(RedisTestLayer),
);

describe("RedisKeyValueStoreLayer", () => {
  it.effect("does not create a missing key during modify", () =>
    Effect.gen(function* () {
      const store = yield* KeyValueStore.KeyValueStore;

      const result = yield* store.modify("missing", (value) => `${value}-updated`);

      expect(Option.isNone(result)).toBe(true);
      expect(yield* store.has("missing")).toBe(false);
    }).pipe(Effect.provide(RedisKeyValueStoreTestLayer)),
  );

  it.effect("round-trips the exact Uint8Array view without adjacent bytes", () =>
    Effect.gen(function* () {
      const store = yield* KeyValueStore.KeyValueStore;
      const backing = Uint8Array.from([99, 0, 255, 128, 42, 77]);
      const view = backing.subarray(1, 5);

      yield* store.set("binary", view);
      const result = yield* store.getUint8Array("binary");
      const bytes = yield* Option.match(result, {
        onNone: () => Effect.dieMessage("Expected the binary key to exist."),
        onSome: Effect.succeed,
      });

      expect(bytes).toStrictEqual(Uint8Array.from([0, 255, 128, 42]));
    }).pipe(Effect.provide(RedisKeyValueStoreTestLayer)),
  );

  it.effect("clears and counts only namespaced key-value entries", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;
      const store = yield* KeyValueStore.KeyValueStore;

      yield* redis.set("unrelated-key", "keep");
      yield* store.set("first", "one");
      yield* store.set("second", "two");

      expect(yield* store.size).toBe(2);

      yield* store.clear;

      expect(yield* store.size).toBe(0);
      expect(yield* redis.get("unrelated-key")).toBe("keep");
    }).pipe(Effect.provide(RedisKeyValueStoreTestLayer)),
  );
});
