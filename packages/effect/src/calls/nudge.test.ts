import { describe, expect, it } from "@effect/vitest";
import { Deferred, Effect, Fiber, Option } from "effect";
import { claimNudge, nudgeSpent, releaseNudge, spendNudge } from "#calls/nudge";
import { RedisTestLayer } from "#testFixtures/redis";

const BUDGET = { callId: "call_nudge_1", memberId: "member_nadia" };

describe("nudge budget", () => {
  it.effect("gives each member one nudge per call", () =>
    Effect.gen(function* () {
      expect(yield* nudgeSpent(BUDGET)).toBe(false);
      expect(yield* claimNudge(BUDGET)).toBe(true);
      expect(yield* nudgeSpent(BUDGET)).toBe(true);
      expect(yield* claimNudge(BUDGET)).toBe(false);
      expect(yield* claimNudge({ ...BUDGET, memberId: "member_grace" })).toBe(true);
      expect(yield* claimNudge({ ...BUDGET, callId: "call_nudge_2" })).toBe(true);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("lets exactly one of two racing claims win", () =>
    Effect.gen(function* () {
      const results = yield* Effect.all([claimNudge(BUDGET), claimNudge(BUDGET)], {
        concurrency: "unbounded",
      });

      expect(results.filter(Boolean)).toHaveLength(1);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("hands the budget back after a release", () =>
    Effect.gen(function* () {
      yield* claimNudge(BUDGET);
      yield* releaseNudge(BUDGET);

      expect(yield* nudgeSpent(BUDGET)).toBe(false);
      expect(yield* claimNudge(BUDGET)).toBe(true);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("spends the budget only when the send succeeds", () =>
    Effect.gen(function* () {
      const sent = yield* spendNudge({ budget: BUDGET, send: Effect.succeed("sent") });
      const again = yield* spendNudge({ budget: BUDGET, send: Effect.succeed("sent") });

      expect([sent, again]).toStrictEqual([Option.some("sent"), Option.none()]);
      expect(yield* nudgeSpent(BUDGET)).toBe(true);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("hands the budget back when the send fails", () =>
    Effect.gen(function* () {
      const failed = yield* spendNudge({ budget: BUDGET, send: Effect.fail("down") }).pipe(
        Effect.flip,
      );

      expect(failed).toBe("down");
      expect(yield* nudgeSpent(BUDGET)).toBe(false);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("hands the budget back when the send is interrupted", () =>
    Effect.gen(function* () {
      const sending = yield* Deferred.make<void>();
      const fiber = yield* spendNudge({
        budget: BUDGET,
        send: Deferred.succeed(sending, undefined).pipe(Effect.zipRight(Effect.never)),
      }).pipe(Effect.fork);

      yield* Deferred.await(sending);
      yield* Fiber.interrupt(fiber);

      expect(yield* nudgeSpent(BUDGET)).toBe(false);
    }).pipe(Effect.provide(RedisTestLayer)),
  );
});
