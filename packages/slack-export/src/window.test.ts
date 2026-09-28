import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { computeWindow, dayFileMayOverlap, isInWindow, tsToMs } from "./window.ts";

const DAY_MS = 86_400_000;
const NEWEST = Date.parse("2026-09-20T00:00:00Z");

describe("tsToMs", () => {
  it("keeps millisecond precision without float drift", () => {
    expect(tsToMs("1760000000.123456")).toBe(1_760_000_000_123);
    expect(tsToMs("1760000000")).toBe(1_760_000_000_000);
    expect(tsToMs("1760000000.5")).toBe(1_760_000_000_500);
  });
});

describe("computeWindow", () => {
  it.each([30, 90] as const)(
    "covers %i whole days ending a day after the newest day file",
    (windowDays) => {
      const window = computeWindow({
        newestDate: Option.some("2026-09-20"),
        fallbackMs: 0,
        windowDays,
      });

      expect(window).toEqual({
        startMs: NEWEST + DAY_MS - windowDays * DAY_MS,
        endMs: NEWEST + 2 * DAY_MS,
        windowDays,
      });
      expect(isInWindow(window.startMs, window)).toBe(true);
      expect(isInWindow(window.startMs - 1, window)).toBe(false);
      expect(isInWindow(window.endMs - 1, window)).toBe(true);
      expect(isInWindow(window.endMs, window)).toBe(false);
    },
  );

  it("keeps an evening message from a local-time day file stamped the next UTC day", () => {
    const window = computeWindow({
      newestDate: Option.some("2026-09-20"),
      fallbackMs: 0,
      windowDays: 30,
    });

    expect(isInWindow(Date.parse("2026-09-21T03:30:00Z"), window)).toBe(true);
  });

  it("ends at the fallback time when there are no day files", () => {
    const window = computeWindow({ newestDate: Option.none(), fallbackMs: NEWEST, windowDays: 30 });

    expect(window).toEqual({ startMs: NEWEST - 30 * DAY_MS, endMs: NEWEST, windowDays: 30 });
  });
});

describe("dayFileMayOverlap", () => {
  const window = computeWindow({
    newestDate: Option.some("2026-09-20"),
    fallbackMs: 0,
    windowDays: 30,
  });

  it("keeps the boundary days and one day either side of the padded window", () => {
    expect(dayFileMayOverlap("2026-08-22", window)).toBe(true);
    expect(dayFileMayOverlap("2026-08-21", window)).toBe(true);
    expect(dayFileMayOverlap("2026-08-20", window)).toBe(false);
    expect(dayFileMayOverlap("2026-09-20", window)).toBe(true);
    expect(dayFileMayOverlap("2026-09-21", window)).toBe(true);
    expect(dayFileMayOverlap("2026-09-22", window)).toBe(true);
    expect(dayFileMayOverlap("2026-09-23", window)).toBe(false);
  });
});
