import type { Context } from "effect";
import type { PassportSubject } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { RedisError, RedisGetCause, RedisSetCause } from "@reintersect/effect/errors";
import { buildScopedKey, RedisClientService } from "@reintersect/effect/services/redis";
import { RedisTestLayer, runRedisCommand } from "@reintersect/effect/test/redis";
import { Effect, Layer, Option } from "effect";
import { readCachedPassport, readCachedVerdict, writeCachedPassport } from "./cache";
import { PASSPORT_FIXTURE } from "./testFixtures";

const SUBJECT = {
  memberId: "member_cache",
  orgId: "org_cache",
  userId: "user_cache",
} satisfies PassportSubject;

const PASSPORT_KEY = `${buildScopedKey("reintersect::{passport}::v1")}::org_cache::member_cache`;
const VERDICT_KEY = `${buildScopedKey("reintersect::{passportEligible}::v1")}::org_cache::member_cache`;

const ttlOf = (key: string) => runRedisCommand((redis) => redis.ttl(key));

const valueOf = (key: string) => runRedisCommand((redis) => redis.get(key));

const unreachableRedis = Layer.succeed(RedisClientService, {
  get: () => new RedisError({ cause: new RedisGetCause({ message: "Redis is down" }) }),
  set: () => new RedisError({ cause: new RedisSetCause({ message: "Redis is down" }) }),
} as unknown as Context.Tag.Service<typeof RedisClientService>);

describe("passport cache", () => {
  it.effect(
    "misses when nothing is stored",
    Effect.fn(function* () {
      expect(Option.isNone(yield* readCachedPassport(SUBJECT))).toBe(true);
      expect(Option.isNone(yield* readCachedVerdict(SUBJECT))).toBe(true);
    }, Effect.provide(RedisTestLayer)),
  );

  it.effect(
    "keeps an eligible passport for ten minutes and its verdict for a day",
    Effect.fn(function* () {
      yield* writeCachedPassport({ subject: SUBJECT, passport: Option.some(PASSPORT_FIXTURE) });

      expect(yield* readCachedPassport(SUBJECT)).toStrictEqual(Option.some(PASSPORT_FIXTURE));
      expect(yield* readCachedVerdict(SUBJECT)).toStrictEqual(Option.some(true));
      expect(yield* ttlOf(PASSPORT_KEY)).toBeGreaterThan(590);
      expect(yield* ttlOf(PASSPORT_KEY)).toBeLessThanOrEqual(600);
      expect(yield* ttlOf(VERDICT_KEY)).toBeGreaterThan(86_390);
    }, Effect.provide(RedisTestLayer)),
  );

  it.effect(
    "remembers an ineligible verdict for two minutes without storing a passport",
    Effect.fn(function* () {
      yield* writeCachedPassport({ subject: SUBJECT, passport: Option.none() });

      expect(yield* readCachedVerdict(SUBJECT)).toStrictEqual(Option.some(false));
      expect(yield* valueOf(PASSPORT_KEY)).toBeNull();
      expect(yield* ttlOf(VERDICT_KEY)).toBeGreaterThan(110);
      expect(yield* ttlOf(VERDICT_KEY)).toBeLessThanOrEqual(120);
    }, Effect.provide(RedisTestLayer)),
  );

  it.effect(
    "treats an unreadable cached passport or verdict as a miss",
    Effect.fn(function* () {
      yield* runRedisCommand((redis) => redis.set(PASSPORT_KEY, JSON.stringify({ nodes: [] })));
      yield* runRedisCommand((redis) => redis.set(VERDICT_KEY, "maybe"));

      expect(Option.isNone(yield* readCachedPassport(SUBJECT))).toBe(true);
      expect(Option.isNone(yield* readCachedVerdict(SUBJECT))).toBe(true);

      yield* runRedisCommand((redis) => redis.set(PASSPORT_KEY, "{not json"));

      expect(Option.isNone(yield* readCachedPassport(SUBJECT))).toBe(true);
    }, Effect.provide(RedisTestLayer)),
  );

  it.effect(
    "reads through and ignores writes when Redis is unreachable",
    Effect.fn(function* () {
      expect(Option.isNone(yield* readCachedPassport(SUBJECT))).toBe(true);
      expect(Option.isNone(yield* readCachedVerdict(SUBJECT))).toBe(true);

      yield* writeCachedPassport({ subject: SUBJECT, passport: Option.some(PASSPORT_FIXTURE) });
      yield* writeCachedPassport({ subject: SUBJECT, passport: Option.none() });
    }, Effect.provide(unreachableRedis)),
  );
});
