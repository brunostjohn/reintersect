import { describe, expect, it } from "@effect/vitest";
import { Duration } from "effect";
import { isNotificationMuteActive, nextNotificationUnmuteAt } from "./notificationMute";

const NOW = Date.UTC(2026, 9, 13, 12);
const HOUR = Duration.toMillis(Duration.hours(1));

describe("isNotificationMuteActive", () => {
  it("is off without a mute stamp, whatever the end time says", () => {
    expect(isNotificationMuteActive(undefined, NOW)).toBe(false);
    expect(isNotificationMuteActive(null, NOW)).toBe(false);
    expect(
      isNotificationMuteActive(
        { notificationsMutedAt: null, notificationsMutedUntil: NOW + HOUR },
        NOW,
      ),
    ).toBe(false);
  });

  it("holds an indefinite mute and a timed mute until its end", () => {
    expect(
      isNotificationMuteActive(
        { notificationsMutedAt: NOW - HOUR, notificationsMutedUntil: null },
        NOW,
      ),
    ).toBe(true);
    expect(
      isNotificationMuteActive(
        { notificationsMutedAt: NOW - HOUR, notificationsMutedUntil: NOW + 1 },
        NOW,
      ),
    ).toBe(true);
  });

  it("lapses at the end time without anything clearing the stamp", () => {
    const window = { notificationsMutedAt: NOW - HOUR, notificationsMutedUntil: NOW };

    expect(isNotificationMuteActive(window, NOW)).toBe(false);
    expect(isNotificationMuteActive(window, NOW - 1)).toBe(true);
  });
});

describe("nextNotificationUnmuteAt", () => {
  it("returns the end of a running timed mute only", () => {
    expect(
      nextNotificationUnmuteAt(
        { notificationsMutedAt: NOW - HOUR, notificationsMutedUntil: NOW + HOUR },
        NOW,
      ),
    ).toBe(NOW + HOUR);
    expect(
      nextNotificationUnmuteAt(
        { notificationsMutedAt: NOW - HOUR, notificationsMutedUntil: null },
        NOW,
      ),
    ).toBeNull();
    expect(
      nextNotificationUnmuteAt(
        { notificationsMutedAt: NOW - HOUR, notificationsMutedUntil: NOW - 1 },
        NOW,
      ),
    ).toBeNull();
    expect(
      nextNotificationUnmuteAt(
        { notificationsMutedAt: null, notificationsMutedUntil: NOW + HOUR },
        NOW,
      ),
    ).toBeNull();
  });
});
