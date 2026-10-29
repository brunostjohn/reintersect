import { expect, layer } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { RedisTestLayer, runRedisCommand } from "@reintersect/effect/test/redis";
import { Duration, Effect, Layer, Option, TestClock, TestServices } from "effect";
import { STORY_COLLAB_LEASE_TTL } from "#collab/config";
import { LEASE_VALIDITY, StoryLease, storyLeaseKey } from "./lease";

const TestLayer = StoryLease.Default.pipe(Layer.provideMerge(RedisTestLayer));

const REPLICA_A = "local:replica-a";

const REPLICA_B = "local:replica-b";

layer(TestLayer, { timeout: "120 seconds" })("story lease", (it) => {
  it.effect("acquires a free lease and re-extends it for the same replica", () =>
    Effect.gen(function* () {
      const lease = yield* StoryLease;

      const storyId = createId();
      const first = yield* lease.acquire({ storyId, replicaKey: REPLICA_A });
      const again = yield* lease.acquire({ storyId, replicaKey: REPLICA_A });
      const ttl = yield* runRedisCommand((redis) => redis.pttl(storyLeaseKey(storyId)));

      expect(Option.isSome(first)).toBe(true);
      expect(Option.isSome(again)).toBe(true);
      expect(yield* lease.holder(storyId)).toEqual(Option.some(REPLICA_A));
      expect(ttl).toBeGreaterThan(0);
      expect(ttl).toBeLessThanOrEqual(Duration.toMillis(STORY_COLLAB_LEASE_TTL));
    }),
  );

  it.effect("measures the lease clock from before the command was sent", () =>
    Effect.gen(function* () {
      const lease = yield* StoryLease;

      yield* TestClock.adjust(Duration.seconds(10));

      const granted = yield* lease.acquire({ storyId: createId(), replicaKey: REPLICA_A });

      expect(Option.map(granted, ({ validUntil }) => validUntil)).toEqual(
        Option.some(Duration.unsafeToNanos(Duration.sum(Duration.seconds(10), LEASE_VALIDITY))),
      );
    }),
  );

  it.effect("refuses a second replica while the lease is held", () =>
    Effect.gen(function* () {
      const lease = yield* StoryLease;

      const storyId = createId();

      yield* lease.acquire({ storyId, replicaKey: REPLICA_A });

      expect(yield* lease.acquire({ storyId, replicaKey: REPLICA_B })).toEqual(Option.none());
      expect(yield* lease.renew({ storyId, replicaKey: REPLICA_B })).toEqual(Option.none());
      expect(yield* lease.release({ storyId, replicaKey: REPLICA_B })).toBe(false);
      expect(yield* lease.holder(storyId)).toEqual(Option.some(REPLICA_A));
    }),
  );

  it.effect("renews only while the replica still holds the lease", () =>
    Effect.gen(function* () {
      const lease = yield* StoryLease;

      const storyId = createId();

      expect(yield* lease.renew({ storyId, replicaKey: REPLICA_A })).toEqual(Option.none());

      yield* lease.acquire({ storyId, replicaKey: REPLICA_A });
      yield* runRedisCommand((redis) => redis.pexpire(storyLeaseKey(storyId), 1000));

      const renewed = yield* lease.renew({ storyId, replicaKey: REPLICA_A });
      const ttl = yield* runRedisCommand((redis) => redis.pttl(storyLeaseKey(storyId)));

      expect(Option.isSome(renewed)).toBe(true);
      expect(ttl).toBeGreaterThan(1000);
    }),
  );

  it.effect("releases only for the holder and frees the lease for others", () =>
    Effect.gen(function* () {
      const lease = yield* StoryLease;

      const storyId = createId();

      yield* lease.acquire({ storyId, replicaKey: REPLICA_A });

      expect(yield* lease.release({ storyId, replicaKey: REPLICA_A })).toBe(true);
      expect(yield* lease.holder(storyId)).toEqual(Option.none());
      expect(yield* lease.release({ storyId, replicaKey: REPLICA_A })).toBe(false);
      expect(Option.isSome(yield* lease.acquire({ storyId, replicaKey: REPLICA_B }))).toBe(true);
      expect(yield* lease.holder(storyId)).toEqual(Option.some(REPLICA_B));
    }),
  );

  it.effect("lets another replica acquire once the lease expires", () =>
    Effect.gen(function* () {
      const lease = yield* StoryLease;

      const storyId = createId();

      yield* lease.acquire({ storyId, replicaKey: REPLICA_A });
      yield* runRedisCommand((redis) => redis.pexpire(storyLeaseKey(storyId), 50));
      yield* Effect.sleep(Duration.millis(200));

      expect(yield* lease.holder(storyId)).toEqual(Option.none());
      expect(yield* lease.renew({ storyId, replicaKey: REPLICA_A })).toEqual(Option.none());
      expect(Option.isSome(yield* lease.acquire({ storyId, replicaKey: REPLICA_B }))).toBe(true);
      expect(yield* lease.holder(storyId)).toEqual(Option.some(REPLICA_B));
      expect(yield* lease.acquire({ storyId, replicaKey: REPLICA_A })).toEqual(Option.none());
    }).pipe(TestServices.provideLive),
  );
});
