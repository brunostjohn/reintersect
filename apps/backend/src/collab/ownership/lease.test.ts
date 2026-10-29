import { describe, expect, it } from "@effect/vitest";
import { Clock, Duration, Effect, Exit, Fiber, Option, Ref, TestClock } from "effect";
import { STORY_COLLAB_LEASE_RENEW_INTERVAL } from "#collab/config";
import { StoryNotOwnerError } from "#collab/types";
import { LEASE_VALIDITY, LeaseClock, StoryLease, whileHoldingLease } from "./lease";

const SECOND = 1_000_000_000n;

const HOLD = {
  storyId: "story1",
  replicaKey: "local:holder",
  lease: LeaseClock.fromRenewStart(0n),
};

const countingLease = (renewals: Ref.Ref<number>, granted: boolean) =>
  StoryLease.make({
    acquire: () => Effect.succeedNone,
    renew: () =>
      Ref.updateAndGet(renewals, (count) => count + 1).pipe(
        Effect.map((count) =>
          Option.liftPredicate(LeaseClock.fromRenewStart(BigInt(count) * SECOND), () => granted),
        ),
      ),
    release: () => Effect.succeed(true),
    holder: () => Effect.succeedNone,
  });

describe("LeaseClock", () => {
  it("trusts the lease for the TTL minus the safety margin", () => {
    expect(Duration.toMillis(LEASE_VALIDITY)).toBe(5000);
    expect(LeaseClock.fromRenewStart(0n).validUntil).toBe(5n * SECOND);
    expect(LeaseClock.fromRenewStart(12n * SECOND).validUntil).toBe(17n * SECOND);
  });

  it("stops trusting the lease exactly at the margin boundary", () => {
    const clock = LeaseClock.fromRenewStart(10n * SECOND);

    expect(LeaseClock.isValid(clock, 10n * SECOND)).toBe(true);
    expect(LeaseClock.isValid(clock, 15n * SECOND - 1n)).toBe(true);
    expect(LeaseClock.isValid(clock, 15n * SECOND)).toBe(false);
    expect(LeaseClock.isValid(clock, 18n * SECOND)).toBe(false);
  });

  it.effect("measures validity from the monotonic renew start", () =>
    Effect.gen(function* () {
      yield* TestClock.adjust(Duration.seconds(3));

      const clock = LeaseClock.fromRenewStart(yield* Clock.currentTimeNanos);

      yield* TestClock.adjust(Duration.millis(4999));
      expect(LeaseClock.isValid(clock, yield* Clock.currentTimeNanos)).toBe(true);

      yield* TestClock.adjust(Duration.millis(1));
      expect(LeaseClock.isValid(clock, yield* Clock.currentTimeNanos)).toBe(false);
    }),
  );
});

describe("whileHoldingLease", () => {
  it.effect("renews the lease while a long takeover runs and hands back the latest one", () =>
    Effect.gen(function* () {
      const renewals = yield* Ref.make(0);

      const holding = yield* Effect.fork(
        whileHoldingLease(HOLD, Effect.as(Effect.sleep(Duration.seconds(7)), "taken")).pipe(
          Effect.provideService(StoryLease, countingLease(renewals, true)),
        ),
      );

      yield* TestClock.adjust(Duration.seconds(7));

      const held = yield* Fiber.join(holding);

      expect(held.value).toBe("taken");
      expect(yield* Ref.get(renewals)).toBe(3);
      expect(held.lease).toEqual(LeaseClock.fromRenewStart(3n * SECOND));
    }),
  );

  it.effect("stops the takeover as not owner once a renewal finds the lease gone", () =>
    Effect.gen(function* () {
      const renewals = yield* Ref.make(0);

      const holding = yield* Effect.fork(
        whileHoldingLease(HOLD, Effect.as(Effect.sleep(Duration.seconds(30)), "taken")).pipe(
          Effect.provideService(StoryLease, countingLease(renewals, false)),
        ),
      );

      yield* TestClock.adjust(STORY_COLLAB_LEASE_RENEW_INTERVAL);

      expect(yield* Fiber.await(holding)).toEqual(
        Exit.fail(new StoryNotOwnerError({ storyId: HOLD.storyId })),
      );
      expect(yield* Ref.get(renewals)).toBe(1);
    }),
  );
});
