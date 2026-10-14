import { describe, expect, it } from "@effect/vitest";
import { Duration, Effect, Equal, Exit } from "effect";
import { InvalidArgumentException } from "#effect/errors";
import { resolveNotificationMute } from "#mutations/notificationMute";

const NOW = Date.UTC(2026, 9, 13, 12);
const HOUR = Duration.toMillis(Duration.hours(1));

describe("resolveNotificationMute", () => {
  it.effect("maps every preset to its window and null to a cleared mute", () =>
    Effect.gen(function* () {
      const windows = yield* Effect.forEach(
        ["one_hour", "eight_hours", "one_day", "one_week", "indefinite", null] as const,
        (preset) => resolveNotificationMute({ choice: { preset }, now: NOW }),
      );

      expect(windows).toStrictEqual([
        { notificationsMutedAt: NOW, notificationsMutedUntil: NOW + HOUR },
        { notificationsMutedAt: NOW, notificationsMutedUntil: NOW + 8 * HOUR },
        { notificationsMutedAt: NOW, notificationsMutedUntil: NOW + 24 * HOUR },
        { notificationsMutedAt: NOW, notificationsMutedUntil: NOW + 7 * 24 * HOUR },
        { notificationsMutedAt: NOW, notificationsMutedUntil: null },
        { notificationsMutedAt: null, notificationsMutedUntil: null },
      ]);
    }),
  );

  it.effect("accepts a typed time inside 30 days and refuses one in the past or beyond", () =>
    Effect.gen(function* () {
      const rejected = Exit.fail(
        new InvalidArgumentException({
          message: "A timed mute needs a time in the next 30 days",
          argumentName: "until",
        }),
      );
      const typed = NOW + 3 * 24 * HOUR;

      const accepted = yield* resolveNotificationMute({
        choice: { preset: "custom", until: typed },
        now: NOW,
      });
      const refused = yield* Effect.forEach([NOW - 1, NOW, NOW + 31 * 24 * HOUR], (until) =>
        resolveNotificationMute({ choice: { preset: "custom", until }, now: NOW }).pipe(
          Effect.exit,
        ),
      );

      expect(accepted).toStrictEqual({ notificationsMutedAt: NOW, notificationsMutedUntil: typed });
      expect(refused).toHaveLength(3);
      expect(refused.every((exit) => Equal.equals(exit, rejected))).toBe(true);
    }),
  );
});
