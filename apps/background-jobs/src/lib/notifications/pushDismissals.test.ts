import { describe, expect, it } from "@effect/vitest";
import { RedisContainerTestLayer, runRedisCommand } from "@reintersect/effect/test";
import { Array, Effect } from "effect";
import {
  PUSH_NOTIFICATION_DISMISSAL_BATCH_SIZE,
  PUSH_NOTIFICATION_DISMISSAL_TTL_SECONDS,
  queuePushNotificationDismissals,
  takePendingPushNotificationDismissals,
} from "./pushDismissals";

describe("pending push notification dismissals", () => {
  it.effect("deduplicates ids and refreshes the seven-day TTL", () =>
    Effect.gen(function* () {
      const key = "reintersect::push-notification-dismissals::{user-id}";

      yield* queuePushNotificationDismissals("user-id", [
        "notification-1",
        "notification-2",
        "notification-1",
      ]);

      expect((yield* runRedisCommand((redis) => redis.smembers(key))).sort()).toStrictEqual([
        "notification-1",
        "notification-2",
      ]);

      const ttl = yield* runRedisCommand((redis) => redis.pttl(key));
      expect(ttl).toBeGreaterThan(PUSH_NOTIFICATION_DISMISSAL_TTL_SECONDS * 1000 - 2000);
      expect(ttl).toBeLessThanOrEqual(PUSH_NOTIFICATION_DISMISSAL_TTL_SECONDS * 1000);
    }).pipe(Effect.provide(RedisContainerTestLayer)),
  );

  it.effect("atomically takes no more than one delivery batch", () =>
    Effect.gen(function* () {
      const key = "reintersect::push-notification-dismissals::{user-id}";
      const ids = Array.makeBy(
        PUSH_NOTIFICATION_DISMISSAL_BATCH_SIZE + 2,
        (index) => `notification-${index}`,
      );

      yield* queuePushNotificationDismissals("user-id", ids);

      const first = yield* takePendingPushNotificationDismissals("user-id");
      const second = yield* takePendingPushNotificationDismissals("user-id");

      expect(first).toHaveLength(PUSH_NOTIFICATION_DISMISSAL_BATCH_SIZE);
      expect(second).toHaveLength(2);
      expect(new Set([...first, ...second])).toStrictEqual(new Set(ids));
      expect(yield* runRedisCommand((redis) => redis.exists(key))).toBe(0);
      expect(yield* runRedisCommand((redis) => redis.pttl(key))).toBe(-2);
    }).pipe(Effect.provide(RedisContainerTestLayer)),
  );
});
