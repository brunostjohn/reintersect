import { describe, expect, it } from "@effect/vitest";
import { memberFocusedRedisKey, REALTIME_ACTIVITY_FOCUS_TTL } from "@reintersect/effect/schema";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { RedisTestLayer, runRedisCommand } from "@reintersect/effect/test";
import { Clock, Duration, Effect, Layer } from "effect";
import { resolveFocusedMembers } from "#lib/notifications/focusedMembers";

const addFocusedPresence = Effect.fn("test.addFocusedPresence")(function* (
  memberId: string,
  score: number,
) {
  const redis = yield* RedisClientService;

  yield* Effect.promise(
    async () =>
      await redis.getConnection.zadd(
        memberFocusedRedisKey(memberId),
        score,
        `${memberId}:connection-1`,
      ),
  );
});

describe("resolveFocusedMembers", () => {
  it.effect("resolves focused presence per member rather than per user", () =>
    Effect.gen(function* () {
      const now = yield* Clock.currentTimeMillis;

      yield* addFocusedPresence("member-1", now);

      const suppressed = yield* resolveFocusedMembers([
        { memberId: "member-1" },
        { memberId: "member-2" },
      ]);

      expect([...suppressed]).toEqual(["member-1"]);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("prunes stale focused presence and leaves the member unsuppressed", () =>
    Effect.gen(function* () {
      const now = yield* Clock.currentTimeMillis;
      const staleScore = now - Duration.toMillis(REALTIME_ACTIVITY_FOCUS_TTL) - 1;

      yield* addFocusedPresence("member-1", staleScore);

      const suppressed = yield* resolveFocusedMembers([{ memberId: "member-1" }]);

      expect(suppressed.size).toBe(0);
      expect(
        yield* runRedisCommand((redis) => redis.zcard(memberFocusedRedisKey("member-1"))),
      ).toBe(0);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("fails open to pushes when the presence read fails", () => {
    const redisLayer = Layer.succeed(RedisClientService, {
      getConnection: {
        zremrangebyscore: () => Promise.reject(new Error("Redis unavailable")),
      },
    } as never);

    return Effect.gen(function* () {
      const suppressed = yield* resolveFocusedMembers([{ memberId: "member-1" }]);

      expect(suppressed.size).toBe(0);
    }).pipe(Effect.provide(redisLayer));
  });

  it.effect("deduplicates members that appear in several notifications", () =>
    Effect.gen(function* () {
      const now = yield* Clock.currentTimeMillis;

      yield* addFocusedPresence("member-1", now);

      const suppressed = yield* resolveFocusedMembers([
        { memberId: "member-1" },
        { memberId: "member-1" },
      ]);

      expect([...suppressed]).toEqual(["member-1"]);
    }).pipe(Effect.provide(RedisTestLayer)),
  );
});
