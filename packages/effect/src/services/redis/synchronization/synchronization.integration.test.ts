// The mutex and signal Lua scripts are verified only against a real Redis server: their unit suites
// run against fake adapters, so this file exercises the scripts through the Testcontainers
// RedisTestLayer that vitest's global setup provides.
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { Effect, Fiber, Option } from "effect";
import { RedisClientService } from "#services/redis";
import { RedisTestLayer, runRedisCommand } from "#testFixtures/redis";

const mutexKey = (id: string) => `reintersect::redis-stream-mailbox::redis-sync:mutex:${id}`;

describe("Redis synchronization against a real server", () => {
  it.live("rejects a second acquisition and releases with its scope", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;
      const id = `mutex-exclusion-${createId()}`;
      const owner = redis.synchronizedMutex(id, { unlockId: "owner" });
      const rival = redis.synchronizedMutex(id, { unlockId: "rival" });

      expect(yield* owner.isLocked).toBe(false);

      yield* Effect.scoped(
        Effect.gen(function* () {
          yield* owner.lock;

          expect(yield* owner.isLocked).toBe(true);
          expect((yield* rival.unsafeLock.pipe(Effect.flip))._tag).toBe(
            "MutexLockAlreadyHeldError",
          );
        }),
      );

      expect(yield* owner.isLocked).toBe(false);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.live("hands ownership to a new unlock id without releasing the lock", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;
      const id = `mutex-handoff-${createId()}`;
      const first = redis.synchronizedMutex(id, { unlockId: "first" });
      const second = redis.synchronizedMutex(id, { unlockId: "second" });

      yield* first.unsafeLock;
      yield* first.passLock("second");

      expect(yield* first.isLocked).toBe(true);
      expect((yield* first.unlock.pipe(Effect.flip))._tag).toBe("MutexLockNotOwnedError");

      yield* second.unlock;

      expect(yield* second.isLocked).toBe(false);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.live("adopts a passed lock and releases it when the adopting scope closes", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;
      const id = `mutex-adopt-${createId()}`;
      const first = redis.synchronizedMutex(id, { unlockId: "first" });
      const second = redis.synchronizedMutex(id, { unlockId: "second" });

      yield* first.unsafeLock;

      expect((yield* second.adopt.pipe(Effect.scoped, Effect.flip))._tag).toBe(
        "MutexLockNotOwnedError",
      );

      yield* first.passLock("second");
      yield* Effect.scoped(
        Effect.gen(function* () {
          yield* second.adopt;

          expect(yield* second.isLocked).toBe(true);
          expect((yield* first.unlock.pipe(Effect.flip))._tag).toBe("MutexLockNotOwnedError");
        }),
      );

      expect(yield* second.isLocked).toBe(false);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.live("breaks a lease held by another handle and reopens the mutex", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;
      const id = `mutex-break-${createId()}`;
      const stuck = redis.synchronizedMutex(id, { unlockId: "stuck" });
      const sweeper = redis.synchronizedMutex(id, { unlockId: "sweeper" });

      yield* stuck.unsafeLock;
      yield* sweeper.forceRelease;

      expect(yield* sweeper.isLocked).toBe(false);
      expect((yield* stuck.renew.pipe(Effect.flip))._tag).toBe("MutexLockNotOwnedError");

      yield* sweeper.unsafeLock;

      expect(yield* sweeper.isLocked).toBe(true);

      yield* sweeper.unlock;
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.live("breaks a lease only while the holder it observed still holds it unrenewed", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;
      const id = `mutex-break-held-${createId()}`;
      const dead = redis.synchronizedMutex(id, { unlockId: "dead" });
      const sweeper = redis.synchronizedMutex(id, { unlockId: "sweeper" });

      yield* dead.unsafeLock;

      const observed = Option.getOrThrow(yield* sweeper.lease);

      expect(observed.unlockId).toBe("dead");
      expect(yield* sweeper.breakIfHeldBy(observed)).toBe("broken");
      expect(yield* sweeper.isLocked).toBe(false);
      expect((yield* dead.renew.pipe(Effect.flip))._tag).toBe("MutexLockNotOwnedError");
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.live("leaves a lock alone once another owner took it after the observation", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;
      const id = `mutex-break-held-other-${createId()}`;
      const dead = redis.synchronizedMutex(id, { unlockId: "dead" });
      const live = redis.synchronizedMutex(id, { unlockId: "live" });
      const sweeper = redis.synchronizedMutex(id, { unlockId: "sweeper" });

      yield* dead.unsafeLock;

      const observed = Option.getOrThrow(yield* sweeper.lease);

      yield* dead.unlock;
      yield* live.unsafeLock;

      expect(yield* sweeper.breakIfHeldBy(observed)).toBe("held");

      yield* live.renew;
      yield* live.unlock;
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.live("leaves a lock alone when its holder renewed the lease after the observation", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;
      const id = `mutex-break-held-renewed-${createId()}`;
      const holder = redis.synchronizedMutex(id, { unlockId: "holder" });
      const sweeper = redis.synchronizedMutex(id, { unlockId: "sweeper" });

      yield* holder.unsafeLock;

      const observed = Option.getOrThrow(yield* sweeper.lease);

      yield* Effect.sleep("20 millis");
      yield* holder.renew;

      expect(yield* sweeper.breakIfHeldBy(observed)).toBe("held");
      expect(yield* sweeper.isLocked).toBe(true);

      yield* holder.unlock;
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.live("reports an open mutex as unlocked without recreating its stream", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;
      const id = `mutex-break-held-open-${createId()}`;
      const sweeper = redis.synchronizedMutex(id, { unlockId: "sweeper" });

      expect(yield* sweeper.lease).toStrictEqual(Option.none());
      expect(
        yield* sweeper.breakIfHeldBy({ acquisitionId: "gone", leaseUntil: 1, unlockId: "gone" }),
      ).toBe("unlocked");
      expect(yield* runRedisCommand((connection) => connection.exists(mutexKey(id)))).toBe(0);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.live("does not extend the key when isLocked probes it", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;
      const id = `mutex-probe-${createId()}`;
      const mutex = redis.synchronizedMutex(id, { unlockId: "owner" });

      yield* mutex.unsafeLock;
      const before = yield* runRedisCommand((connection) => connection.pttl(mutexKey(id)));

      yield* Effect.sleep("150 millis");
      yield* mutex.isLocked;
      const after = yield* runRedisCommand((connection) => connection.pttl(mutexKey(id)));

      expect(after).toBeLessThan(before);

      yield* mutex.unlock;
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.live("delivers a one-shot to waiters attached before and after the send", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;
      const oneShot = redis.oneShot(`one-shot-${createId()}`);
      const early = yield* oneShot.await.pipe(Effect.fork);

      yield* Effect.sleep("100 millis");
      yield* oneShot.send;
      yield* Fiber.join(early);
      yield* oneShot.await;
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.live("interrupts an attached fiber from another handle", () =>
    Effect.gen(function* () {
      const redis = yield* RedisClientService;
      const id = `fiber-interrupt-${createId()}`;
      const target = yield* Effect.never.pipe(Effect.fork);

      yield* Effect.scoped(
        Effect.gen(function* () {
          yield* redis.synchronizedFiberInterrupt(id).attachFiber(target);

          yield* Effect.sleep("100 millis");
          yield* redis.synchronizedFiberInterrupt(id).interrupt;
          yield* Fiber.await(target);
        }),
      );

      expect(Option.isSome(yield* Fiber.poll(target))).toBe(true);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.live(
    "ignores a retained completed interrupt and still hears a fresh one after expiry",
    () =>
      Effect.gen(function* () {
        const redis = yield* RedisClientService;
        const id = `fiber-interrupt-replay-${createId()}`;
        const first = yield* Effect.never.pipe(Effect.fork);

        yield* Effect.scoped(
          Effect.gen(function* () {
            yield* redis.synchronizedFiberInterrupt(id).attachFiber(first);

            yield* Effect.sleep("100 millis");
            yield* redis.synchronizedFiberInterrupt(id).interrupt;
            yield* Fiber.await(first);
          }),
        );

        const second = yield* Effect.never.pipe(Effect.fork);

        yield* Effect.scoped(
          Effect.gen(function* () {
            yield* redis.synchronizedFiberInterrupt(id).attachFiber(second);

            yield* Effect.sleep("300 millis");

            expect(Option.isNone(yield* Fiber.poll(second))).toBe(true);

            yield* Effect.sleep("5500 millis");
            yield* redis.synchronizedFiberInterrupt(id).interrupt;
            yield* Fiber.await(second);
          }),
        );

        expect(Option.isSome(yield* Fiber.poll(second))).toBe(true);
      }).pipe(Effect.provide(RedisTestLayer)),
    20_000,
  );
});
