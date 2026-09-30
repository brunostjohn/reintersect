import { describe, expect, it } from "@effect/vitest";
import { Duration, Effect, Option, TestClock } from "effect";
import {
  conversationCookieJar,
  conversationCookieJarKey,
  memoryCookieJar,
  parseSetCookie,
} from "#ai/adapters/codex/cookies";
import { RedisClientService } from "#services/redis";
import { RedisTestLayer, runRedisCommand } from "#testFixtures/redis";

const NOW = 1_700_000_000_000;

describe("parseSetCookie", () => {
  it("keeps allowlisted cookies with the lifetime the server declared", () => {
    expect(
      parseSetCookie(
        "__oailb=lb-1; Path=/; Expires=Thu, 01 Jan 2099 00:00:00 GMT; Max-Age=3600; HttpOnly; Secure",
        NOW,
      ),
    ).toStrictEqual(Option.some({ name: "__oailb", value: "lb-1", expiresAt: NOW + 3_600_000 }));
    expect(
      parseSetCookie(
        "__cf_bm=bm-1; Path=/; Domain=chatgpt.com; Expires=Wed, 23 Sep 2026 10:43:53 GMT",
        NOW,
      ),
    ).toStrictEqual(
      Option.some({
        name: "__cf_bm",
        value: "bm-1",
        expiresAt: Date.parse("Wed, 23 Sep 2026 10:43:53 GMT"),
      }),
    );
    expect(parseSetCookie("cf_chl_rc_m=1; Max-Age=60", NOW)).toStrictEqual(
      Option.some({ name: "cf_chl_rc_m", value: "1", expiresAt: NOW + 60_000 }),
    );
  });

  it("drops account cookies, session cookies, and malformed pairs", () => {
    expect(parseSetCookie("_account=secret; Max-Age=3600; Path=/", NOW)).toStrictEqual(
      Option.none(),
    );
    expect(parseSetCookie("__oailb=lb-1; Path=/; Secure", NOW)).toStrictEqual(Option.none());
    expect(parseSetCookie("=oops; Max-Age=10", NOW)).toStrictEqual(Option.none());
    expect(parseSetCookie("__oailb=lb-1; Expires=not-a-date", NOW)).toStrictEqual(Option.none());
  });
});

describe("memoryCookieJar", () => {
  it.effect("returns the newest value per name and forgets expired cookies", () =>
    Effect.gen(function* () {
      const jar = memoryCookieJar();

      yield* jar.store([
        { name: "__oailb", value: "lb-1", expiresAt: 60_000 },
        { name: "__cf_bm", value: "bm-1", expiresAt: 30_000 },
      ]);
      yield* jar.store([{ name: "__oailb", value: "lb-2", expiresAt: 60_000 }]);

      expect(yield* jar.read).toStrictEqual([
        { name: "__oailb", value: "lb-2", expiresAt: 60_000 },
        { name: "__cf_bm", value: "bm-1", expiresAt: 30_000 },
      ]);

      yield* TestClock.adjust(Duration.seconds(45));

      expect(yield* jar.read).toStrictEqual([
        { name: "__oailb", value: "lb-2", expiresAt: 60_000 },
      ]);
    }),
  );
});

describe("conversationCookieJar", () => {
  it("keys the jar by conversation and account", () => {
    expect(conversationCookieJarKey("conv_1", "auth_1")).toBe(
      "reintersect::codex::cookies::{conv_1}::auth_1",
    );
  });

  it.effect("stores the conversation's cookies in Redis until the longest one expires", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;
      const jar = conversationCookieJar({
        redis,
        conversationId: "conv_1",
        accountRowId: "auth_1",
      });
      const key = conversationCookieJarKey("conv_1", "auth_1");

      yield* jar.store([
        { name: "__oailb", value: "lb-1", expiresAt: 3_600_000 },
        { name: "__cf_bm", value: "bm-1", expiresAt: 1_800_000 },
      ]);

      const ttl = yield* runRedisCommand((client) => client.pttl(key));

      expect(ttl).toBeGreaterThan(3_590_000);
      expect(ttl).toBeLessThanOrEqual(3_600_000);
      expect(yield* jar.read).toStrictEqual([
        { name: "__oailb", value: "lb-1", expiresAt: 3_600_000 },
        { name: "__cf_bm", value: "bm-1", expiresAt: 1_800_000 },
      ]);

      yield* TestClock.adjust(Duration.minutes(45));

      expect(yield* jar.read).toStrictEqual([
        { name: "__oailb", value: "lb-1", expiresAt: 3_600_000 },
      ]);

      yield* jar.store([{ name: "__oailb", value: "lb-2", expiresAt: 7_200_000 }]);

      expect(
        yield* conversationCookieJar({ redis, conversationId: "conv_1", accountRowId: "auth_1" })
          .read,
      ).toStrictEqual([{ name: "__oailb", value: "lb-2", expiresAt: 7_200_000 }]);
      expect(
        yield* conversationCookieJar({ redis, conversationId: "conv_2", accountRowId: "auth_1" })
          .read,
      ).toStrictEqual([]);
      expect(
        yield* conversationCookieJar({ redis, conversationId: "conv_1", accountRowId: "auth_2" })
          .read,
      ).toStrictEqual([]);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("ignores a stored value it cannot decode", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;

      yield* runRedisCommand((client) =>
        client.set(conversationCookieJarKey("conv_3", "auth_1"), "nope"),
      );

      expect(
        yield* conversationCookieJar({ redis, conversationId: "conv_3", accountRowId: "auth_1" })
          .read,
      ).toStrictEqual([]);
    }).pipe(Effect.provide(RedisTestLayer)),
  );
});
