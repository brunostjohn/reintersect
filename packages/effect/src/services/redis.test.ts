import { describe, expect, it } from "@effect/vitest";
import { Duration, Effect } from "effect";
import { afterEach, beforeEach } from "vitest";
import {
  getBunRedis,
  getRedis,
  redisTest,
  resetRedisTest,
  restoreRedisTest,
} from "@/services/redis/testHarness";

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

  it.effect("sets Bun Redis keys with EX seconds when expire is provided", () => {
    Object.defineProperty(process.versions, "bun", {
      configurable: true,
      value: "1.0.0",
    });

    return redisTest(
      Effect.fn("redis.test.setBunWithExpiry")(function* (redis) {
        yield* redis.set("cache-key", "cache-value", { expire: Duration.seconds(30) });

        expect(getBunRedis()?.set).toHaveBeenCalledExactlyOnceWith(
          "cache-key",
          "cache-value",
          "EX",
          30,
        );
        expect(getRedis()?.set).not.toHaveBeenCalled();
      }),
    );
  });

  it.effect("sets Bun Redis keys without expiration arguments", () => {
    Object.defineProperty(process.versions, "bun", {
      configurable: true,
      value: "1.0.0",
    });

    return redisTest(
      Effect.fn("redis.test.setBunWithoutExpiry")(function* (redis) {
        yield* redis.set("cache-key", "cache-value");

        expect(getBunRedis()?.set).toHaveBeenCalledExactlyOnceWith("cache-key", "cache-value");
        expect(getBunRedis()?.get).not.toHaveBeenCalled();
        expect(getRedis()?.set).not.toHaveBeenCalled();
      }),
    );
  });

  it.effect("sets Bun Redis keys with EX seconds when expire and get are provided", () => {
    Object.defineProperty(process.versions, "bun", {
      configurable: true,
      value: "1.0.0",
    });

    return redisTest(
      Effect.fn("redis.test.setBunWithExpiryAndGet")(function* (redis) {
        const result = yield* redis.set("cache-key", "cache-value", {
          expire: Duration.seconds(30),
          get: true,
        });

        expect(getBunRedis()?.set).toHaveBeenCalledExactlyOnceWith(
          "cache-key",
          "cache-value",
          "EX",
          30,
        );
        expect(getBunRedis()?.get).toHaveBeenCalledExactlyOnceWith("cache-key");
        expect(getRedis()?.set).not.toHaveBeenCalled();
        expect(result).toBe("cached-value");
      }),
    );
  });
});
