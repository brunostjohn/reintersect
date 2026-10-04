import type { ActivitySignalOptions } from "./activitySignal.ts";
import { describe, expect, it } from "@effect/vitest";
import { FastCheck } from "effect";
import { activitySignalOf } from "./activitySignal.ts";

const DAY_MS = 86_400_000;

const NOW = Date.UTC(2026, 9, 1);

const WINDOW_DAYS = 90;

const WINDOW_START = NOW - WINDOW_DAYS * DAY_MS;

const signal = (channel: Partial<ActivitySignalOptions["channel"]>) =>
  activitySignalOf({
    channel: {
      activeDaysInWindow: null,
      recentMessageCount: null,
      activityCoveredSinceMs: null,
      ...channel,
    },
    nowMs: NOW,
    windowDays: WINDOW_DAYS,
  });

describe("activitySignalOf from an export", () => {
  it("reads active days in the window as active", () => {
    expect(signal({ activeDaysInWindow: 3 })).toBe("active");
  });

  it("reads zero active days as inactive because the export window is complete", () => {
    expect(signal({ activeDaysInWindow: 0 })).toBe("inactive");
  });
});

describe("activitySignalOf from OAuth search", () => {
  it.each([
    ["recent messages", 4, null, "active"],
    ["recent messages with partial coverage", 4, NOW - DAY_MS, "active"],
    ["no messages without coverage", 0, null, "unknown"],
    ["no messages with partial coverage", 0, WINDOW_START + DAY_MS, "unknown"],
    ["no messages with coverage from the window start", 0, WINDOW_START, "inactive"],
    ["no messages with coverage beyond the window", 0, WINDOW_START - DAY_MS, "inactive"],
    ["coverage without a message count", null, WINDOW_START - DAY_MS, "unknown"],
    ["no activity data at all", null, null, "unknown"],
  ] as const)("reads %s as %s", (_, recentMessageCount, activityCoveredSinceMs, expected) => {
    expect(signal({ recentMessageCount, activityCoveredSinceMs })).toBe(expected);
  });
});

describe("activitySignalOf properties", () => {
  const countArbitrary = FastCheck.option(FastCheck.nat(10), { nil: null });

  const coverageArbitrary = FastCheck.option(
    FastCheck.integer({ min: WINDOW_START - 30 * DAY_MS, max: NOW }),
    { nil: null },
  );

  it.prop(
    "never reads a channel as inactive without a zero message count",
    [countArbitrary, countArbitrary, coverageArbitrary],
    ([activeDaysInWindow, recentMessageCount, activityCoveredSinceMs]) => {
      const zeroCount =
        activeDaysInWindow === 0 || (activeDaysInWindow === null && recentMessageCount === 0);
      const inactive =
        signal({ activeDaysInWindow, recentMessageCount, activityCoveredSinceMs }) === "inactive";

      expect(!inactive || zeroCount).toBe(true);
    },
  );

  it.prop(
    "never proves an OAuth channel inactive when coverage stops short of the window",
    [
      countArbitrary,
      FastCheck.option(FastCheck.integer({ min: WINDOW_START + 1, max: NOW }), { nil: null }),
    ],
    ([recentMessageCount, activityCoveredSinceMs]) => {
      expect(signal({ recentMessageCount, activityCoveredSinceMs })).not.toBe("inactive");
    },
  );
});
