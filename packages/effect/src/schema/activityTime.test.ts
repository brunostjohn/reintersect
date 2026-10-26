import { describe, expect, it } from "vitest";
import { activityTimeBucket } from "./activityTime";

const NOON = new Date(2026, 9, 22, 12, 0).getTime();

const daysBefore = (days: number, hour = 9) => new Date(2026, 9, 22 - days, hour, 0).getTime();

describe("activityTimeBucket", () => {
  it("buckets by calendar day, not by elapsed hours", () => {
    expect(activityTimeBucket(daysBefore(0, 0), NOON)).toBe("today");
    expect(activityTimeBucket(daysBefore(1, 23), NOON)).toBe("yesterday");
    expect(activityTimeBucket(daysBefore(6), NOON)).toBe("thisWeek");
    expect(activityTimeBucket(daysBefore(7), NOON)).toBe("earlier");
  });
});
