import { afterEach, describe, expect, it, vi } from "vitest";
import { getDayGroupLabel, getDayKey } from "./dateGrouping";

describe("getDayKey", () => {
  it("gives timestamps from the same day the same key", () => {
    const firstKey = getDayKey(new Date(2026, 4, 18, 9));
    const secondKey = getDayKey(new Date(2026, 4, 18, 10));

    expect(firstKey).toBe(secondKey);
  });

  it("gives timestamps from different days different keys", () => {
    const aprilThirtiethKey = getDayKey(new Date(2026, 3, 30, 9));
    const mayEighteenthKey = getDayKey(new Date(2026, 4, 18, 9));

    expect(aprilThirtiethKey).not.toBe(mayEighteenthKey);
  });

  it("does not collapse dates from different months with the same day of month", () => {
    const juneThirdKey = getDayKey(new Date(2026, 5, 3, 9));
    const julyThirdKey = getDayKey(new Date(2026, 6, 3, 9));

    expect(juneThirdKey).not.toBe(julyThirdKey);
  });

  it("does not collapse dates from different years with the same month and day", () => {
    const thisYearKey = getDayKey(new Date(2026, 5, 3, 9));
    const nextYearKey = getDayKey(new Date(2027, 5, 3, 9));

    expect(thisYearKey).not.toBe(nextYearKey);
  });

  it("accepts timestamps and ISO strings", () => {
    const date = new Date(2026, 4, 18, 9);

    expect(getDayKey(date.getTime())).toBe(getDayKey(date));
    expect(getDayKey(date.toISOString())).toBe(getDayKey(date));
  });
});

describe("getDayGroupLabel", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const labelForDaysAgo = (daysAgo: number) => {
    const date = new Date(2026, 4, 18, 12);
    date.setDate(date.getDate() - daysAgo);

    return getDayGroupLabel(getDayKey(date), date.getTime());
  };

  it("labels the current and previous day by name", () => {
    vi.useFakeTimers({ now: new Date(2026, 4, 18, 12) });

    expect(labelForDaysAgo(0)).toBe("Today");
    expect(labelForDaysAgo(1)).toBe("Yesterday");
  });

  it("labels two and three days ago with the weekday", () => {
    vi.useFakeTimers({ now: new Date(2026, 4, 18, 12) });

    expect(labelForDaysAgo(2)).toBe("Saturday");
    expect(labelForDaysAgo(3)).toBe("Friday");
  });

  it("labels older days with the full date", () => {
    vi.useFakeTimers({ now: new Date(2026, 4, 18, 12) });

    expect(labelForDaysAgo(9)).toBe("May 9, 2026");
  });
});
