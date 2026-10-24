import { describe, expect, it } from "@effect/vitest";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { ConfigProvider, Effect, Layer, Option, TestClock } from "effect";
import {
  ambientJevKey,
  circleAgentProactiveEnabled,
  jevCallAllowed,
  proactiveSpendKey,
  recordJevCall,
  recordSpend,
  spendAllowed,
} from "./spend.ts";

const ORGANIZATION_ID = "org-spend";

const NOW = Date.parse("2026-10-22T18:00:00.000Z");

const NEXT_DAY = Date.parse("2026-10-23T00:30:00.000Z");

const TWO_DAYS_SECONDS = 2 * 24 * 60 * 60;

const withCaps = (entries: ReadonlyArray<readonly [string, string]>) =>
  Effect.withConfigProvider(ConfigProvider.fromMap(new Map(entries)));

const readCounter = (key: string) =>
  Effect.gen(function* () {
    const redis = yield* RedisClientService;

    return yield* Effect.promise(() => redis.getConnection.get(key));
  });

const readTtl = (key: string) =>
  Effect.gen(function* () {
    const redis = yield* RedisClientService;

    return yield* Effect.promise(() => redis.getConnection.ttl(key));
  });

const rejected = () => Promise.reject(new Error("redis is down"));

interface FailingTransaction {
  readonly incr: () => FailingTransaction;
  readonly incrbyfloat: () => FailingTransaction;
  readonly expire: () => FailingTransaction;
  readonly exec: () => Promise<never>;
}

const failingTransaction: FailingTransaction = {
  incr: () => failingTransaction,
  incrbyfloat: () => failingTransaction,
  expire: () => failingTransaction,
  exec: rejected,
};

const RedisDown = Layer.succeed(RedisClientService, {
  getConnection: { get: rejected, multi: () => failingTransaction },
} as never);

describe("proactive spend", () => {
  it.effect("adds each call's cost to the organisation's UTC day and keeps it for two days", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      yield* recordSpend(ORGANIZATION_ID, Option.some(0.25));
      yield* recordSpend(ORGANIZATION_ID, Option.some(0.5));
      yield* recordSpend(ORGANIZATION_ID, Option.none());

      const key = proactiveSpendKey(ORGANIZATION_ID, "2026-10-22");
      const ttl = yield* readTtl(key);

      expect(key).toBe("circle-chat:proactive-spend:org-spend:2026-10-22");
      expect(Number(yield* readCounter(key))).toBeCloseTo(0.76);
      expect(ttl).toBeGreaterThan(TWO_DAYS_SECONDS - 60);
      expect(ttl).toBeLessThanOrEqual(TWO_DAYS_SECONDS);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("stops at the daily cap and starts again on the next UTC day", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      expect(yield* spendAllowed(ORGANIZATION_ID)).toBe(true);

      yield* recordSpend(ORGANIZATION_ID, Option.some(0.6));

      expect(yield* spendAllowed(ORGANIZATION_ID)).toBe(true);

      yield* recordSpend(ORGANIZATION_ID, Option.some(0.6));

      expect(yield* spendAllowed(ORGANIZATION_ID)).toBe(false);
      expect(yield* spendAllowed("org-other")).toBe(true);

      yield* TestClock.setTime(NEXT_DAY);

      expect(yield* spendAllowed(ORGANIZATION_ID)).toBe(true);
    }).pipe(
      withCaps([["STRUCTURING_PROACTIVE_DAILY_USD_CAP", "1"]]),
      Effect.provide(RedisTestLayer),
    ),
  );

  it.effect("counts ambient Jev calls against their daily cap", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      yield* recordJevCall(ORGANIZATION_ID);

      expect(yield* jevCallAllowed(ORGANIZATION_ID)).toBe(true);

      yield* recordJevCall(ORGANIZATION_ID);

      const key = ambientJevKey(ORGANIZATION_ID, "2026-10-22");

      expect(yield* jevCallAllowed(ORGANIZATION_ID)).toBe(false);
      expect(yield* readCounter(key)).toBe("2");
      expect(yield* readTtl(key)).toBeGreaterThan(TWO_DAYS_SECONDS - 60);
    }).pipe(withCaps([["AMBIENT_JEV_DAILY_CALLS_CAP", "2"]]), Effect.provide(RedisTestLayer)),
  );

  it.effect("fails closed when Redis is unavailable and never fails the caller", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      expect(yield* spendAllowed(ORGANIZATION_ID)).toBe(false);
      expect(yield* jevCallAllowed(ORGANIZATION_ID)).toBe(false);

      yield* recordSpend(ORGANIZATION_ID, Option.some(1));
      yield* recordJevCall(ORGANIZATION_ID);
    }).pipe(Effect.provide(RedisDown)),
  );

  it.effect("defaults the caps and keeps proactive lanes on unless switched off", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW);

      expect(yield* circleAgentProactiveEnabled).toBe(true);
      expect(
        yield* circleAgentProactiveEnabled.pipe(withCaps([["CIRCLE_AGENT_PROACTIVE", "false"]])),
      ).toBe(false);

      yield* recordSpend(ORGANIZATION_ID, Option.some(4));

      expect(yield* spendAllowed(ORGANIZATION_ID)).toBe(true);

      yield* recordSpend(ORGANIZATION_ID, Option.some(1));

      expect(yield* spendAllowed(ORGANIZATION_ID)).toBe(false);
    }).pipe(withCaps([]), Effect.provide(RedisTestLayer)),
  );
});
