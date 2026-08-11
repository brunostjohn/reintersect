import { describe, expect, it } from "@effect/vitest";
import { Duration, Effect, Layer, Schema } from "effect";
import { SESSION_TTL_MAX, SESSION_TTL_MIN } from "#ai/adapters/claudeCode/constants";
import { getSessionId } from "#ai/adapters/claudeCode/sessionId";
import { makeRedisKeyValueStoreKey, RedisKeyValueStoreLayer } from "#services/redisKeyValueStore";
import { RedisContainerTestLayer, runRedisCommand } from "#testFixtures/redis";

const SessionTestLayer = RedisKeyValueStoreLayer.pipe(Layer.provideMerge(RedisContainerTestLayer));

describe("getSessionId", () => {
  it.effect("atomically stores and refreshes a session with expiry", () =>
    Effect.gen(function* () {
      const key = makeRedisKeyValueStoreKey("{claude-code}:session-id:key-hash");

      const created = yield* getSessionId("key-hash");
      const stored = yield* runRedisCommand((redis) => redis.get(key));
      const { ttl: storedTtlSeconds } = yield* Schema.decodeUnknown(
        Schema.Struct({ ttl: Schema.Number }),
      )(JSON.parse(stored ?? "null"));
      expect(yield* runRedisCommand((redis) => redis.pexpire(key, 60_000))).toBe(1);

      const refreshed = yield* getSessionId("key-hash");
      const ttl = yield* runRedisCommand((redis) => redis.pttl(key));

      expect(refreshed).toBe(created);
      expect(ttl).toBeGreaterThanOrEqual(
        Duration.seconds(storedTtlSeconds).pipe(Duration.toMillis) - 2000,
      );
      expect(ttl).toBeLessThanOrEqual(Duration.seconds(storedTtlSeconds).pipe(Duration.toMillis));
      expect(ttl).toBeGreaterThanOrEqual(SESSION_TTL_MIN.pipe(Duration.toMillis) - 2000);
      expect(ttl).toBeLessThanOrEqual(SESSION_TTL_MAX.pipe(Duration.toMillis));
      expect(JSON.parse(stored ?? "null")).toMatchObject({ id: created });
    }).pipe(Effect.provide(SessionTestLayer)),
  );
});
