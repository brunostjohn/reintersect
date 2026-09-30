import { describe, expect, it } from "@effect/vitest";
import { Duration, Effect, Option } from "effect";
import { PUBLIC_RECAP_CHROME_FIXTURE } from "#testFixtures/publicRecap";
import { RedisTestLayer, runRedisCommand } from "#testFixtures/redis";
import {
  cachePublicRecapAccess,
  cachePublicRecapChrome,
  evictPublicRecap,
  readCachedPublicRecapAccess,
  readCachedPublicRecapChrome,
  trackedPublicRecapTokens,
  trackPublicRecapPath,
} from "./publicRecapCache";
import { publicRecapChromeKey, publicRecapPathsKey, publicRecapTokenKey } from "./publicRecapKeys";
import { hashSecret } from "./secrets";

const CALL_ID = "call-public-recap";
const SHARE_TOKEN = "S".repeat(43);
const GUEST_TOKEN = "G".repeat(43);

describe("public recap cache", () => {
  it.effect("misses, then serves the chrome it cached for two hours", () =>
    Effect.gen(function* () {
      const miss = yield* readCachedPublicRecapChrome(CALL_ID);

      yield* cachePublicRecapChrome({ callId: CALL_ID, chrome: PUBLIC_RECAP_CHROME_FIXTURE });

      const hit = yield* readCachedPublicRecapChrome(CALL_ID);
      const ttl = yield* runRedisCommand((redis) => redis.ttl(publicRecapChromeKey(CALL_ID)));

      expect(Option.isNone(miss)).toBe(true);
      expect(hit).toStrictEqual(Option.some(PUBLIC_RECAP_CHROME_FIXTURE));
      expect(ttl).toBeGreaterThan(Duration.toSeconds(Duration.minutes(119)));
      expect(ttl).toBeLessThanOrEqual(Duration.toSeconds(Duration.hours(2)));
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("treats an unreadable chrome as a miss", () =>
    Effect.gen(function* () {
      yield* runRedisCommand((redis) => redis.set(publicRecapChromeKey(CALL_ID), "{not json"));

      expect(Option.isNone(yield* readCachedPublicRecapChrome(CALL_ID))).toBe(true);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("serves a cached chrome as the summary chrome only, whatever the entry holds", () =>
    Effect.gen(function* () {
      yield* runRedisCommand((redis) =>
        redis.set(
          publicRecapChromeKey(CALL_ID),
          JSON.stringify({
            ...PUBLIC_RECAP_CHROME_FIXTURE,
            transcript: { segmentCount: 1, firstSeq: 0, lastSeq: 0 },
            chat: { messageCount: 1 },
            citeTimes: { "0": 0 },
            segments: [{ seq: 0, text: "Pricing ships Thursday." }],
            messages: [{ id: "message-1", text: "Thursday works" }],
          }),
        ),
      );

      expect(yield* readCachedPublicRecapChrome(CALL_ID)).toStrictEqual(
        Option.some(PUBLIC_RECAP_CHROME_FIXTURE),
      );
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("keeps a token's access for the ttl it was given", () =>
    Effect.gen(function* () {
      const tokenHash = hashSecret(GUEST_TOKEN);
      const access = {
        _tag: "guest" as const,
        callId: CALL_ID,
        inviteId: "invite-1",
        expiresAt: Date.parse("2026-10-23T12:00:00.000Z"),
        participantIds: ["participant-greta"],
      };

      yield* cachePublicRecapAccess({ tokenHash, access, ttl: Duration.minutes(5) });

      const hit = yield* readCachedPublicRecapAccess(tokenHash);
      const ttl = yield* runRedisCommand((redis) => redis.ttl(publicRecapTokenKey(tokenHash)));

      expect(hit).toStrictEqual(Option.some(access));
      expect(ttl).toBeLessThanOrEqual(300);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("evicts the chrome and every token but keeps the paths", () =>
    Effect.gen(function* () {
      yield* cachePublicRecapChrome({ callId: CALL_ID, chrome: PUBLIC_RECAP_CHROME_FIXTURE });
      yield* Effect.forEach([SHARE_TOKEN, GUEST_TOKEN], (token) =>
        Effect.zipRight(
          trackPublicRecapPath({ callId: CALL_ID, token }),
          cachePublicRecapAccess({
            tokenHash: hashSecret(token),
            access: { _tag: "share", callId: CALL_ID },
            ttl: Duration.hours(2),
          }),
        ),
      );

      const evicted = yield* evictPublicRecap(CALL_ID);
      const remaining = yield* runRedisCommand((redis) =>
        redis.exists(
          publicRecapChromeKey(CALL_ID),
          publicRecapTokenKey(hashSecret(SHARE_TOKEN)),
          publicRecapTokenKey(hashSecret(GUEST_TOKEN)),
        ),
      );
      const pathsTtl = yield* runRedisCommand((redis) => redis.ttl(publicRecapPathsKey(CALL_ID)));

      expect([...evicted].sort()).toStrictEqual([GUEST_TOKEN, SHARE_TOKEN]);
      expect(remaining).toBe(0);
      expect([...(yield* trackedPublicRecapTokens(CALL_ID))].sort()).toStrictEqual([
        GUEST_TOKEN,
        SHARE_TOKEN,
      ]);
      expect(pathsTtl).toBeGreaterThan(Duration.toSeconds(Duration.days(61)));
    }).pipe(Effect.provide(RedisTestLayer)),
  );
});
