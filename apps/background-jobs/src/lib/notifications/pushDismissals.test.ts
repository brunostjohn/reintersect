import { describe, expect, it } from "@effect/vitest";
import { RedisTest, RedisTestLayer } from "@reintersect/effect/test";
import { Array, Effect, pipe } from "effect";
import {
  PUSH_NOTIFICATION_DISMISSAL_BATCH_SIZE,
  PUSH_NOTIFICATION_DISMISSAL_TTL_SECONDS,
  queuePushNotificationDismissals,
  takePendingPushNotificationDismissals,
} from "./pushDismissals";

describe("pending push notification dismissals", () => {
  it.effect("deduplicates ids and refreshes the seven-day TTL", () =>
    Effect.gen(function* () {
      const redis = yield* RedisTest;

      yield* queuePushNotificationDismissals("user-id", [
        "notification-1",
        "notification-2",
        "notification-1",
      ]);

      expect(
        pipe(
          yield* redis.getSets,
          (sets) => Array.fromIterable(sets.values()),
          Array.map((set) => Array.fromIterable(set).sort()),
        ),
      ).toStrictEqual([["notification-1", "notification-2"]]);
      expect(Array.fromIterable((yield* redis.getExpirations).values())).toStrictEqual([
        PUSH_NOTIFICATION_DISMISSAL_TTL_SECONDS,
      ]);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("atomically takes no more than one delivery batch", () =>
    Effect.gen(function* () {
      const redis = yield* RedisTest;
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
      expect(yield* redis.getSets).toStrictEqual(new Map());
      expect(yield* redis.getExpirations).toStrictEqual(new Map());
    }).pipe(Effect.provide(RedisTestLayer)),
  );
});
