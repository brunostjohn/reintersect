import type { RedisMock } from "./testHarness/types";
import { Effect } from "effect";
import { vi } from "vitest";
import { RedisClientService } from "#services/redis";

const redisInstances = vi.hoisted(() => [] as RedisMock[]);
const bunRedisInstances = vi.hoisted(() => [] as RedisMock[]);
const originalBunVersion = process.versions.bun;

vi.mock("ioredis", () => {
  class Redis implements RedisMock {
    del = vi.fn().mockResolvedValue(1);
    duplicate = vi.fn(() => this);
    exists = vi.fn().mockResolvedValue(1);
    get = vi.fn().mockResolvedValue("cached-value");
    getdel = vi.fn().mockResolvedValue("cached-value");
    getBuffer = vi.fn().mockResolvedValue(Buffer.from([0, 255, 128, 42]));
    off = vi.fn();
    on = vi.fn().mockReturnThis();
    ping = vi.fn().mockResolvedValue("PONG");
    publish = vi.fn().mockResolvedValue(1);
    quit = vi.fn().mockResolvedValue("OK");
    scan = vi.fn().mockResolvedValue(["0", ["first", "second"]]);
    set = vi.fn().mockResolvedValue("OK");
    subscribe = vi.fn().mockResolvedValue(1);
    unlink = vi.fn().mockResolvedValue(2);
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
    getdel = vi.fn().mockResolvedValue("cached-value");
    getBuffer = vi.fn().mockResolvedValue(Buffer.from([0, 255, 128, 42]));
    off = vi.fn();
    on = vi.fn().mockReturnThis();
    ping = vi.fn().mockResolvedValue("PONG");
    publish = vi.fn().mockResolvedValue(1);
    quit = vi.fn().mockResolvedValue("OK");
    scan = vi.fn().mockResolvedValue(["0", ["first", "second"]]);
    set = vi.fn().mockResolvedValue("OK");
    subscribe = vi.fn().mockResolvedValue(1);
    unlink = vi.fn().mockResolvedValue(2);
    unsubscribe = vi.fn().mockResolvedValue(1);

    close = vi.fn();

    constructor() {
      bunRedisInstances.push(this);
    }
  }

  return { RedisClient };
});

const withRedis = Effect.fn("redis.test.withRedis")(function* <A, E, R>(
  f: (redis: RedisClientService) => Effect.Effect<A, E, R>,
) {
  const redis = yield* RedisClientService;

  return yield* f(redis);
});

export const redisTest = <A, E, R>(f: (redis: RedisClientService) => Effect.Effect<A, E, R>) =>
  withRedis(f).pipe(Effect.provide(RedisClientService.Default), Effect.scoped);

export const getRedis = () => redisInstances[0];

export const getBunRedis = () => bunRedisInstances[0];

export const resetRedisTest = () => {
  process.env.REDIS_URL = "redis://localhost:6379";
  redisInstances.length = 0;
  bunRedisInstances.length = 0;
  Object.defineProperty(process.versions, "bun", {
    configurable: true,
    value: originalBunVersion,
  });
};

export const restoreRedisTest = () => {
  Object.defineProperty(process.versions, "bun", {
    configurable: true,
    value: originalBunVersion,
  });
};
