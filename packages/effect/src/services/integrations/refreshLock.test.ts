import { describe, expect, it } from "@effect/vitest";
import { Effect, Ref } from "effect";
import { withRefreshLock } from "#services/integrations/refreshLock";
import { RedisTestLayer } from "#testFixtures/redis";

const MEMBER_ID = "mem_01JQZX9K2M4N6P8R";

const LOCK = { provider: "Github", memberId: MEMBER_ID } as const;

describe("withRefreshLock", () => {
  it.live("serialises concurrent refreshes of the same connection", () =>
    Effect.gen(function* () {
      const inFlight = yield* Ref.make(0);
      const overlaps = yield* Ref.make(0);
      const completions = yield* Ref.make(0);

      const criticalSection = Effect.gen(function* () {
        const entered = yield* Ref.updateAndGet(inFlight, (count) => count + 1);

        if (entered > 1) yield* Ref.update(overlaps, (count) => count + 1);

        yield* Effect.sleep("25 millis");
        yield* Ref.update(inFlight, (count) => count - 1);
        yield* Ref.update(completions, (count) => count + 1);
      });

      yield* Effect.all(
        [
          withRefreshLock(LOCK, criticalSection),
          withRefreshLock(LOCK, criticalSection),
          withRefreshLock(LOCK, criticalSection),
        ],
        { concurrency: "unbounded" },
      );

      expect(yield* Ref.get(overlaps)).toBe(0);
      expect(yield* Ref.get(completions)).toBe(3);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.live("lets a different member refresh at the same time", () =>
    Effect.gen(function* () {
      const concurrent = yield* Ref.make(0);
      const peak = yield* Ref.make(0);
      const first = yield* Effect.makeLatch();
      const second = yield* Effect.makeLatch();

      const criticalSection = (mine: Effect.Latch, other: Effect.Latch) =>
        Effect.gen(function* () {
          const entered = yield* Ref.updateAndGet(concurrent, (count) => count + 1);

          yield* Ref.update(peak, (highest) => Math.max(highest, entered));
          yield* mine.open;
          yield* other.await.pipe(Effect.timeout("10 seconds"));
          yield* Ref.update(concurrent, (count) => count - 1);
        });

      yield* Effect.all(
        [
          withRefreshLock(
            { provider: "Github", memberId: "mem_first" },
            criticalSection(first, second),
          ),
          withRefreshLock(
            { provider: "Github", memberId: "mem_second" },
            criticalSection(second, first),
          ),
        ],
        { concurrency: "unbounded" },
      );

      expect(yield* Ref.get(peak)).toBe(2);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.live("releases the lock when the guarded refresh fails", () =>
    Effect.gen(function* () {
      const attempts = yield* Ref.make(0);

      yield* withRefreshLock(
        LOCK,
        Ref.update(attempts, (count) => count + 1).pipe(
          Effect.andThen(Effect.fail("refresh rejected" as const)),
        ),
      ).pipe(Effect.flip);

      yield* withRefreshLock(
        LOCK,
        Ref.update(attempts, (count) => count + 1),
      );

      expect(yield* Ref.get(attempts)).toBe(2);
    }).pipe(Effect.provide(RedisTestLayer)),
  );
});
