import { expect, it } from "@effect/vitest";
import { RedisTestLayer, runRedisCommand } from "@reintersect/effect/test/redis";
import { Array, Clock, Effect } from "effect";
import { cleanFinishedJobs } from "./cleanFinishedJobs";

it.live("cleans old terminal jobs across queues while preserving recent and unfinished work", () =>
  Effect.gen(function* () {
    const now = yield* Clock.currentTimeMillis;
    const old = now - 3 * 24 * 60 * 60 * 1000;
    const completed = "bull:{first}";
    const failed = "bull:{second}";
    const ids = Array.range(1, 101).map(String);

    yield* runRedisCommand((redis) =>
      redis.zadd(`${completed}:completed`, ...ids.flatMap((id) => [old, id])),
    );
    yield* runRedisCommand((redis) => redis.zadd(`${failed}:failed`, old, "old", now, "recent"));
    yield* runRedisCommand((redis) => redis.hset(`${completed}:1`, "finishedOn", old));
    yield* runRedisCommand((redis) => redis.hset(`${failed}:old`, "failedReason", "unavailable"));
    yield* runRedisCommand((redis) => redis.hset(`${failed}:recent`, "failedReason", "recent"));
    yield* runRedisCommand((redis) => redis.rpush(`${failed}:wait`, "waiting"));
    yield* runRedisCommand((redis) => redis.zadd(`${completed}:parent:failed`, old, "child"));

    yield* cleanFinishedJobs(48);

    expect(
      yield* runRedisCommand((redis) =>
        redis.exists(`${completed}:completed`, `${completed}:1`, `${failed}:old`),
      ),
    ).toBe(0);
    expect(yield* runRedisCommand((redis) => redis.zrange(`${failed}:failed`, 0, -1))).toEqual([
      "recent",
    ]);
    expect(yield* runRedisCommand((redis) => redis.exists(`${failed}:recent`))).toBe(1);
    expect(yield* runRedisCommand((redis) => redis.lrange(`${failed}:wait`, 0, -1))).toEqual([
      "waiting",
    ]);
    expect(
      yield* runRedisCommand((redis) => redis.zrange(`${completed}:parent:failed`, 0, -1)),
    ).toEqual(["child"]);
  }).pipe(Effect.provide(RedisTestLayer)),
);

it.live("removes only finished, unindexed jobs old enough for cleanup", () =>
  Effect.gen(function* () {
    const now = yield* Clock.currentTimeMillis;
    const prefix = "bull:{lost-index}:";
    const old = now - 12 * 3_600_000;
    const keys = ["failed-orphan", "completed-orphan", "recent", "waiting", "locked", "unfinished"];
    yield* Effect.forEach(keys, (id) =>
      runRedisCommand((redis) =>
        redis.hset(
          prefix + id,
          "name",
          "test",
          "opts",
          "{}",
          "data",
          "{}",
          "finishedOn",
          id === "recent" ? now : old,
          id === "completed-orphan" ? "returnvalue" : "failedReason",
          "result",
        ),
      ),
    );
    yield* runRedisCommand((redis) => redis.hdel(`${prefix}unfinished`, "finishedOn"));
    yield* runRedisCommand((redis) => redis.rpush(`${prefix}wait`, "waiting"));
    yield* runRedisCommand((redis) => redis.set(`${prefix}locked:lock`, "token"));
    yield* runRedisCommand((redis) => redis.rpush(`${prefix}failed-orphan:logs`, "error"));

    yield* cleanFinishedJobs(8);

    expect(
      yield* runRedisCommand((redis) =>
        redis.exists(
          `${prefix}failed-orphan`,
          `${prefix}completed-orphan`,
          `${prefix}failed-orphan:logs`,
        ),
      ),
    ).toBe(0);
    expect(
      yield* runRedisCommand((redis) =>
        redis.exists(
          `${prefix}recent`,
          `${prefix}waiting`,
          `${prefix}locked`,
          `${prefix}unfinished`,
        ),
      ),
    ).toBe(4);
  }).pipe(Effect.provide(RedisTestLayer)),
);
