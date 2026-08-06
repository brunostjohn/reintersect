import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { getSessionId } from "#ai/adapters/claudeCode/sessionId";
import { makeRedisKeyValueStoreKey, RedisKeyValueStoreLayer } from "#services/redisKeyValueStore";
import { RedisTest, RedisTestLayer } from "#testFixtures/redis";

const SessionTestLayer = RedisKeyValueStoreLayer.pipe(Layer.provideMerge(RedisTestLayer));

describe("getSessionId", () => {
  it.effect("atomically stores and refreshes a session with expiry", () =>
    Effect.gen(function* () {
      const redis = yield* RedisTest;
      const key = makeRedisKeyValueStoreKey("{claude-code}:session-id:key-hash");

      const created = yield* getSessionId("key-hash");
      const refreshed = yield* getSessionId("key-hash");
      const expirations = yield* redis.getExpirations;
      const store = yield* redis.getStore;
      const stored = store.get(key);

      expect(refreshed).toBe(created);
      expect(expirations.get(key)).toBeGreaterThan(0);
      expect(typeof stored?.value).toBe("string");
      expect(JSON.parse(stored?.value as string)).toMatchObject({ id: created });
    }).pipe(Effect.provide(SessionTestLayer)),
  );
});
