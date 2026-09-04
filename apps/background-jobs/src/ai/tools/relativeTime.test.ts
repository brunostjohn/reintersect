import { describe, expect, it } from "@effect/vitest";
import { formatRelativeTime } from "./relativeTime";

const NOW = Date.parse("2026-09-01T12:00:00Z");
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe("formatRelativeTime", () => {
  it.each([
    [0, "just now"],
    [30 * SECOND, "just now"],
    [60 * SECOND, "1 minute ago"],
    [5 * MINUTE, "5 minutes ago"],
    [70 * MINUTE, "1 hour ago"],
    [3 * HOUR, "3 hours ago"],
    [30 * HOUR, "yesterday"],
    [3 * DAY, "3 days ago"],
    [4 * 7 * DAY, "4 weeks ago"],
  ])("renders %d ms ago as %s", (elapsed, expected) => {
    expect(formatRelativeTime(NOW - elapsed, NOW)).toBe(expected);
  });

  it("clamps timestamps from the future to just now", () => {
    expect(formatRelativeTime(NOW + HOUR, NOW)).toBe("just now");
  });
});
