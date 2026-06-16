import { describe, expect, it } from "vitest";
import { getNotificationDayKey } from "./dateGrouping";

describe("getNotificationDayKey", () => {
  it("gives notifications from the same day the same key", () => {
    const firstKey = getNotificationDayKey(new Date(2026, 4, 18, 9));
    const secondKey = getNotificationDayKey(new Date(2026, 4, 18, 10));

    expect(firstKey).toBe(secondKey);
  });

  it("gives notifications from different days different keys", () => {
    const aprilThirtiethKey = getNotificationDayKey(new Date(2026, 3, 30, 9));
    const mayEighteenthKey = getNotificationDayKey(new Date(2026, 4, 18, 9));

    expect(aprilThirtiethKey).not.toBe(mayEighteenthKey);
  });

  it("does not collapse dates from different months with the same day of month", () => {
    const juneThirdKey = getNotificationDayKey(new Date(2026, 5, 3, 9));
    const julyThirdKey = getNotificationDayKey(new Date(2026, 6, 3, 9));

    expect(juneThirdKey).not.toBe(julyThirdKey);
  });

  it("does not collapse dates from different years with the same month and day", () => {
    const thisYearKey = getNotificationDayKey(new Date(2026, 5, 3, 9));
    const nextYearKey = getNotificationDayKey(new Date(2027, 5, 3, 9));

    expect(thisYearKey).not.toBe(nextYearKey);
  });

  it("accepts timestamps and ISO strings", () => {
    const date = new Date(2026, 4, 18, 9);

    expect(getNotificationDayKey(date.getTime())).toBe(getNotificationDayKey(date));
    expect(getNotificationDayKey(date.toISOString())).toBe(getNotificationDayKey(date));
  });
});
