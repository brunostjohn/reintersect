/// <reference types="jest" />

import { clockTime } from "@/lib/calendarTime";
import { inboxDayLabel, inboxRowTime } from "./inboxTime";

const at = (day: number, hour: number, minute = 0) =>
  new Date(2026, 9, day, hour, minute).getTime();

describe("inboxRowTime", () => {
  const now = at(2, 15, 30);

  it("shows now for the last minute", () => {
    expect(inboxRowTime(now - 20_000, now)).toEqual({ label: "now", spoken: "just now" });
  });

  it("shows compact minutes within the hour", () => {
    expect(inboxRowTime(at(2, 15, 25), now)).toEqual({ label: "5m", spoken: "5 minutes ago" });
  });

  it("shows compact hours earlier today", () => {
    expect(inboxRowTime(at(2, 9, 10), now)).toEqual({ label: "6h", spoken: "6 hours ago" });
  });

  it("shows the clock time inside older day groups instead of repeating the date", () => {
    const yesterday = at(1, 23, 5);
    const older = new Date(2026, 8, 20, 8, 45).getTime();

    expect(inboxRowTime(yesterday, now)).toEqual({
      label: clockTime(yesterday),
      spoken: clockTime(yesterday),
    });
    expect(inboxRowTime(older, now).label).toBe(clockTime(older));
    expect(inboxRowTime(older, now).label).not.toMatch(/2026|Sep/);
  });

  it("keeps minutes for a notification from just before midnight", () => {
    expect(inboxRowTime(at(1, 23, 50), at(2, 0, 10)).label).toBe("20m");
  });

  it("treats a timestamp slightly in the future as now", () => {
    expect(inboxRowTime(now + 5000, now).label).toBe("now");
  });
});

describe("inboxDayLabel", () => {
  const now = at(9, 10);
  const weekday = (timestamp: number) =>
    new Date(timestamp).toLocaleDateString(undefined, { weekday: "long" });

  it("names today and yesterday from the catalog", () => {
    expect(inboxDayLabel(at(9, 0, 1), now)).toBe("Today");
    expect(inboxDayLabel(at(8, 23, 59), now)).toBe("Yesterday");
  });

  it("uses the weekday within the past week", () => {
    expect(inboxDayLabel(at(7, 12), now)).toBe(weekday(at(7, 12)));
    expect(inboxDayLabel(at(3, 12), now)).toBe(weekday(at(3, 12)));
  });

  it("uses the date once the weekday would repeat, without the current year", () => {
    const label = inboxDayLabel(at(2, 12), now);

    expect(label).toBe(
      new Date(at(2, 12)).toLocaleDateString(undefined, { day: "numeric", month: "long" }),
    );
    expect(label).not.toContain("2026");
  });

  it("adds the year for an earlier year", () => {
    const lastYear = new Date(2025, 11, 1, 9).getTime();

    expect(inboxDayLabel(lastYear, now)).toContain("2025");
  });
});
