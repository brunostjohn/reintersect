import { describe, expect, it } from "@effect/vitest";
import { Array, Duration, Effect, Layer, Schema } from "effect";
import { SESSION_TTL_MAX, SESSION_TTL_MIN } from "#ai/adapters/claudeCode/constants";
import { getSessionId } from "#ai/adapters/claudeCode/sessionId";
import { makeRedisKeyValueStoreKey, RedisKeyValueStoreLayer } from "#services/redisKeyValueStore";
import { RedisTestLayer, runRedisCommand } from "#testFixtures/redis";

const SessionTestLayer = RedisKeyValueStoreLayer.pipe(Layer.provideMerge(RedisTestLayer));

const storedSession = (credentialsId: string) =>
  runRedisCommand((redis) =>
    redis.get(makeRedisKeyValueStoreKey(`{claude-code}:session-id:${credentialsId}`)),
  ).pipe(Effect.map((stored) => JSON.parse(stored ?? "null")));

describe("getSessionId", () => {
  it.effect("atomically stores and refreshes a session with expiry", () =>
    Effect.gen(function* () {
      const key = makeRedisKeyValueStoreKey("{claude-code}:session-id:auth_refresh");

      const created = yield* getSessionId("auth_refresh");
      const { ttl: storedTtlSeconds } = yield* Schema.decodeUnknown(
        Schema.Struct({ ttl: Schema.Number }),
      )(yield* storedSession("auth_refresh"));
      expect(yield* runRedisCommand((redis) => redis.pexpire(key, 60_000))).toBe(1);

      const refreshed = yield* getSessionId("auth_refresh");
      const ttl = yield* runRedisCommand((redis) => redis.pttl(key));

      expect(refreshed).toBe(created);
      expect(ttl).toBeGreaterThanOrEqual(
        Duration.seconds(storedTtlSeconds).pipe(Duration.toMillis) - 2000,
      );
      expect(ttl).toBeLessThanOrEqual(Duration.seconds(storedTtlSeconds).pipe(Duration.toMillis));
      expect(ttl).toBeGreaterThanOrEqual(SESSION_TTL_MIN.pipe(Duration.toMillis) - 2000);
      expect(ttl).toBeLessThanOrEqual(SESSION_TTL_MAX.pipe(Duration.toMillis));
      expect(yield* storedSession("auth_refresh")).toMatchObject({ id: created });
    }).pipe(Effect.provide(SessionTestLayer)),
  );

  it.effect("converges on a single id when cold callers race", () =>
    Effect.gen(function* () {
      const claimed = yield* Effect.all(
        Array.makeBy(16, () => getSessionId("auth_race")),
        { concurrency: "unbounded" },
      );

      expect(new Set(claimed).size).toBe(1);
      expect(yield* storedSession("auth_race")).toMatchObject({ id: claimed[0] });
    }).pipe(Effect.provide(SessionTestLayer)),
  );

  it.effect("keeps distinct credential partitions apart", () =>
    Effect.gen(function* () {
      const first = yield* getSessionId("auth_partition_a");
      const second = yield* getSessionId("auth_partition_b");

      expect(first).not.toBe(second);
    }).pipe(Effect.provide(SessionTestLayer)),
  );
});
