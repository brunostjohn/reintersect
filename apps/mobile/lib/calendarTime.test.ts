/// <reference types="jest" />

import { CLOCK_HOUR_OPTIONS, clockTime, isSameCalendarDay } from "./calendarTime";

describe("isSameCalendarDay", () => {
  it("compares local calendar days, not 24h windows", () => {
    expect(isSameCalendarDay(new Date(2026, 2, 8, 0, 30), new Date(2026, 2, 8, 23, 30))).toBe(true);
    expect(isSameCalendarDay(new Date(2026, 2, 8, 23, 30), new Date(2026, 2, 9, 0, 30))).toBe(
      false,
    );
  });
});

describe("clockTime", () => {
  it("follows the device clock setting", () => {
    const date = new Date(2026, 0, 1, 15, 42);
    const expected = new Intl.DateTimeFormat(undefined, {
      hour: "numeric",
      minute: "2-digit",
      ...CLOCK_HOUR_OPTIONS,
    });
    expect(clockTime(date)).toBe(expected.format(date));
    expect(clockTime(date.getTime())).toBe(expected.format(date));
  });
});
