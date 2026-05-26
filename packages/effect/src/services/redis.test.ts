import { describe, expect, it } from "@effect/vitest";
import { Duration, Effect } from "effect";
import { afterEach, beforeEach, vi } from "vitest";
import { RedisClientService } from "./redis";

const redisInstances = vi.hoisted(() => [] as RedisMock[]);
const bunRedisInstances = vi.hoisted(() => [] as RedisMock[]);
const originalBunVersion = process.versions.bun;

interface RedisMock {
  del: ReturnType<typeof vi.fn>;
  duplicate: ReturnType<typeof vi.fn>;
  exists: ReturnType<typeof vi.fn>;
  get: ReturnType<typeof vi.fn>;
  ping: ReturnType<typeof vi.fn>;
  publish: ReturnType<typeof vi.fn>;
  quit: ReturnType<typeof vi.fn>;
  set: ReturnType<typeof vi.fn>;
}

vi.mock("ioredis", () => {
  class Redis implements RedisMock {
    del = vi.fn().mockResolvedValue(1);
    duplicate = vi.fn(() => this);
    exists = vi.fn().mockResolvedValue(1);
    get = vi.fn().mockResolvedValue("cached-value");
    on = vi.fn();
    ping = vi.fn().mockResolvedValue("PONG");
    publish = vi.fn().mockResolvedValue(1);
    quit = vi.fn().mockResolvedValue("OK");
    set = vi.fn().mockResolvedValue("OK");
    subscribe = vi.fn().mockResolvedValue(1);
    unsubscribe = vi.fn().mockResolvedValue(1);

    constructor() {
      redisInstances.push(this);
    }
  }

  return { default: Redis };
});

vi.mock("bun", () => {
  class RedisClient implements RedisMock {
    del = vi.fn().mockResolvedValue(1);
    duplicate = vi.fn(() => this);
    exists = vi.fn().mockResolvedValue(true);
    get = vi.fn().mockResolvedValue("cached-value");
    on = vi.fn();
    ping = vi.fn().mockResolvedValue("PONG");
    publish = vi.fn().mockResolvedValue(1);
    quit = vi.fn().mockResolvedValue("OK");
    set = vi.fn().mockResolvedValue("OK");
    subscribe = vi.fn().mockResolvedValue(1);
    unsubscribe = vi.fn().mockResolvedValue(1);

    close = vi.fn();

    constructor() {
      bunRedisInstances.push(this);
    }
  }

  return { RedisClient };
});

const runWithRedis = <A, E>(effect: Effect.Effect<A, E, RedisClientService>) =>
  Effect.runPromise(effect.pipe(Effect.provide(RedisClientService.Default), Effect.scoped));

const withRedis = <A, E>(
  f: (redis: RedisClientService) => Effect.Effect<A, E>,
): Effect.Effect<A, E, RedisClientService> =>
  Effect.gen(function* () {
    const redis = yield* RedisClientService;
    return yield* f(redis);
  });

describe("RedisClientService.set", () => {
  beforeEach(() => {
    process.env.REDIS_URL = "redis://localhost:6379";
    redisInstances.length = 0;
    bunRedisInstances.length = 0;
    Object.defineProperty(process.versions, "bun", {
      configurable: true,
      value: originalBunVersion,
    });
  });

  afterEach(() => {
    Object.defineProperty(process.versions, "bun", {
      configurable: true,
      value: originalBunVersion,
    });
  });

  it("sets a key with EX seconds when expire is provided", async () => {
    await runWithRedis(
      withRedis((redis) =>
        redis.set("cache-key", "cache-value", {
          expire: Duration.seconds(30),
        }),
      ),
    );

    expect(redisInstances[0]?.set).toHaveBeenCalledExactlyOnceWith(
      "cache-key",
      "cache-value",
      "EX",
      30,
    );
    expect(redisInstances[0]?.get).not.toHaveBeenCalled();
  });

  it("sets a key without expiration arguments when expire is not provided", async () => {
    await runWithRedis(withRedis((redis) => redis.set("cache-key", "cache-value")));

    expect(redisInstances[0]?.set).toHaveBeenCalledExactlyOnceWith("cache-key", "cache-value");
    expect(redisInstances[0]?.get).not.toHaveBeenCalled();
  });

  it("returns the written value when get is requested", async () => {
    const result = await runWithRedis(
      withRedis((redis) => redis.set("cache-key", { cached: true }, { get: true })),
    );

    expect(redisInstances[0]?.set).toHaveBeenCalledExactlyOnceWith(
      "cache-key",
      JSON.stringify({ cached: true }),
    );
    expect(redisInstances[0]?.get).toHaveBeenCalledExactlyOnceWith("cache-key");
    expect(result).toBe("cached-value");
  });

  it("sets a key with EX seconds when expire and get are provided", async () => {
    const result = await runWithRedis(
      withRedis((redis) =>
        redis.set("cache-key", "cache-value", {
          expire: Duration.seconds(30),
          get: true,
        }),
      ),
    );

    expect(redisInstances[0]?.set).toHaveBeenCalledExactlyOnceWith(
      "cache-key",
      "cache-value",
      "EX",
      30,
    );
    expect(redisInstances[0]?.get).toHaveBeenCalledExactlyOnceWith("cache-key");
    expect(result).toBe("cached-value");
  });

  it("sets Bun Redis keys with EX seconds when expire is provided", async () => {
    Object.defineProperty(process.versions, "bun", {
      configurable: true,
      value: "1.0.0",
    });

    await runWithRedis(
      withRedis((redis) =>
        redis.set("cache-key", "cache-value", {
          expire: Duration.seconds(30),
        }),
      ),
    );

    expect(bunRedisInstances[0]?.set).toHaveBeenCalledExactlyOnceWith(
      "cache-key",
      "cache-value",
      "EX",
      30,
    );
    expect(redisInstances[0]?.set).not.toHaveBeenCalled();
  });

  it("sets Bun Redis keys without expiration arguments when expire is not provided", async () => {
    Object.defineProperty(process.versions, "bun", {
      configurable: true,
      value: "1.0.0",
    });

    await runWithRedis(withRedis((redis) => redis.set("cache-key", "cache-value")));

    expect(bunRedisInstances[0]?.set).toHaveBeenCalledExactlyOnceWith("cache-key", "cache-value");
    expect(bunRedisInstances[0]?.get).not.toHaveBeenCalled();
    expect(redisInstances[0]?.set).not.toHaveBeenCalled();
  });

  it("sets Bun Redis keys with EX seconds when expire and get are provided", async () => {
    Object.defineProperty(process.versions, "bun", {
      configurable: true,
      value: "1.0.0",
    });

    const result = await runWithRedis(
      withRedis((redis) =>
        redis.set("cache-key", "cache-value", {
          expire: Duration.seconds(30),
          get: true,
        }),
      ),
    );

    expect(bunRedisInstances[0]?.set).toHaveBeenCalledExactlyOnceWith(
      "cache-key",
      "cache-value",
      "EX",
      30,
    );
    expect(bunRedisInstances[0]?.get).toHaveBeenCalledExactlyOnceWith("cache-key");
    expect(redisInstances[0]?.set).not.toHaveBeenCalled();
    expect(result).toBe("cached-value");
  });
});
