import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { computeWindow, isInWindow } from "./window.ts";

const DAY_MS = 86_400_000;
const NEWEST = Date.parse("2026-09-20T00:00:00Z");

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
