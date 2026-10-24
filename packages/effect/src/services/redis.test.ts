import { describe, expect, it } from "@effect/vitest";
import { Duration, Effect } from "effect";
import { afterEach, beforeEach } from "vitest";
import {
  getBunRedis,
  getRedis,
  redisTest,
  resetRedisTest,
  restoreRedisTest,
} from "#services/redis/testHarness";

describe("RedisClientService.set", () => {
  beforeEach(resetRedisTest);
  afterEach(restoreRedisTest);

  it.effect("sets a key with EX seconds when expire is provided", () =>
    redisTest(
      Effect.fn("redis.test.setWithExpiry")(function* (redis) {
        yield* redis.set("cache-key", "cache-value", { expire: Duration.seconds(30) });

        expect(getRedis()?.set).toHaveBeenCalledExactlyOnceWith(
          "cache-key",
          "cache-value",
          "EX",
          30,
        );
        expect(getRedis()?.get).not.toHaveBeenCalled();
      }),
    ),
  );

  it.effect("sets a key without expiration arguments", () =>
    redisTest(
      Effect.fn("redis.test.setWithoutExpiry")(function* (redis) {
        yield* redis.set("cache-key", "cache-value");

        expect(getRedis()?.set).toHaveBeenCalledExactlyOnceWith("cache-key", "cache-value");
        expect(getRedis()?.get).not.toHaveBeenCalled();
      }),
    ),
  );

  it.effect("returns the written value when get is requested", () =>
    redisTest(
      Effect.fn("redis.test.setAndGet")(function* (redis) {
        const result = yield* redis.set("cache-key", { cached: true }, { get: true });

        expect(getRedis()?.set).toHaveBeenCalledExactlyOnceWith(
          "cache-key",
          JSON.stringify({ cached: true }),
        );
        expect(getRedis()?.get).toHaveBeenCalledExactlyOnceWith("cache-key");
        expect(result).toBe("cached-value");
      }),
    ),
  );

  it.effect("sets a key with EX seconds when expire and get are provided", () =>
    redisTest(
      Effect.fn("redis.test.setWithExpiryAndGet")(function* (redis) {
        const result = yield* redis.set("cache-key", "cache-value", {
          expire: Duration.seconds(30),
          get: true,
        });

        expect(getRedis()?.set).toHaveBeenCalledExactlyOnceWith(
          "cache-key",
          "cache-value",
          "EX",
          30,
        );
        expect(getRedis()?.get).toHaveBeenCalledExactlyOnceWith("cache-key");
        expect(result).toBe("cached-value");
      }),
    ),
  );

  it.effect("keeps every command on ioredis when running under Bun", () => {
    Object.defineProperty(process.versions, "bun", {
      configurable: true,
      value: "1.0.0",
    });

    return redisTest(
      Effect.fn("redis.test.setUnderBun")(function* (redis) {
        const result = yield* redis.set("cache-key", "cache-value", {
          expire: Duration.seconds(30),
          get: true,
        });

        expect(getRedis()?.set).toHaveBeenCalledExactlyOnceWith(
          "cache-key",
          "cache-value",
          "EX",
          30,
        );
        expect(getRedis()?.get).toHaveBeenCalledExactlyOnceWith("cache-key");
        expect(getBunRedis()).toBeUndefined();
        expect(result).toBe("cached-value");
      }),
    );
  });
});
