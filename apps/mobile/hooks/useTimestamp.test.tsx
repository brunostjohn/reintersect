/// <reference types="jest" />
import { renderHook } from "@testing-library/react-native";
import { calendarDate, clockTime } from "@/lib/calendarTime";
import { useTimestamp } from "./useTimestamp";

const renderAt = (now: Date, timestamp: Date) => {
  jest.useFakeTimers({ now });
  return renderHook(() => useTimestamp(timestamp)).result.current;
};

describe("useTimestamp", () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it("says yesterday only for the previous calendar day", () => {
    const sunday = new Date(2026, 9, 4, 18, 27);

    expect(renderAt(new Date(2026, 9, 5, 8, 36), sunday)).toBe(`Yesterday at ${clockTime(sunday)}`);
  });

  it("names the weekday for two calendar days back within the same week", () => {
    const monday = new Date(2026, 9, 5, 16, 50);
    const weekday = monday.toLocaleDateString(undefined, { weekday: "long" });

    expect(renderAt(new Date(2026, 9, 7, 8, 36), monday)).toBe(
      `${weekday} at ${clockTime(monday)}`,
    );
  });

  it("uses the calendar date for two calendar days back across a week boundary", () => {
    const saturday = new Date(2026, 9, 3, 16, 50);

    expect(renderAt(new Date(2026, 9, 5, 8, 36), saturday)).toBe(
      `${calendarDate(saturday)} at ${clockTime(saturday)}`,
    );
  });
});
