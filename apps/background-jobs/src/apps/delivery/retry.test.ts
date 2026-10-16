import { describe, expect, it } from "@effect/vitest";
import { Array, Duration, Effect, Number, Option } from "effect";
import { nextLifecycleRetryDelay } from "#apps/delivery/retry";
import { APP_LIFECYCLE_MAX_ATTEMPTS } from "#apps/delivery/types";

const millisOf = (delay: Option.Option<Duration.Duration>) =>
  Duration.toMillis(Option.getOrThrow(delay));

const expectJitteredAround = (
  delay: Option.Option<Duration.Duration>,
  nominal: Duration.Duration,
) => {
  expect(millisOf(delay)).toBeGreaterThanOrEqual(0.8 * Duration.toMillis(nominal));
  expect(millisOf(delay)).toBeLessThanOrEqual(1.2 * Duration.toMillis(nominal));
};

describe("nextLifecycleRetryDelay", () => {
  it.effect("doubles from one minute, caps at six hours and stops after the attempt budget", () =>
    Effect.gen(function* () {
      const first = yield* nextLifecycleRetryDelay(1);
      const ninth = yield* nextLifecycleRetryDelay(9);
      const tenth = yield* nextLifecycleRetryDelay(10);
      const last = yield* nextLifecycleRetryDelay(APP_LIFECYCLE_MAX_ATTEMPTS - 1);
      const spent = yield* nextLifecycleRetryDelay(APP_LIFECYCLE_MAX_ATTEMPTS);

      expectJitteredAround(first, Duration.minutes(1));
      expectJitteredAround(ninth, Duration.minutes(256));
      expectJitteredAround(tenth, Duration.hours(6));
      expectJitteredAround(last, Duration.hours(6));
      expect(spent).toEqual(Option.none());
    }),
  );

  it.effect("spreads the whole retry budget across roughly three days", () =>
    Effect.gen(function* () {
      const delays = yield* Effect.forEach(
        Array.range(1, APP_LIFECYCLE_MAX_ATTEMPTS - 1),
        nextLifecycleRetryDelay,
      );

      const totalHours = Duration.toHours(
        Duration.millis(Number.sumAll(Array.map(delays, millisOf))),
      );

      expect(totalHours).toBeGreaterThan(54);
      expect(totalHours).toBeLessThan(83);
    }),
  );
});
