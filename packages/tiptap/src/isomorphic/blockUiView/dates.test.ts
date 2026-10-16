import { describe, expect, it } from "vitest";
import { compareBlockDates, formatBlockDate, parseBlockDate } from "./dates.ts";

describe("block dates", () => {
  it("parses calendar days as local noon and instants as instants", () => {
    const day = parseBlockDate("2026-10-12");

    expect(day?.getFullYear()).toBe(2026);
    expect(day?.getMonth()).toBe(9);
    expect(day?.getDate()).toBe(12);
    expect(day?.getHours()).toBe(12);
    expect(parseBlockDate("2026-10-12T21:00:00.000Z")?.toISOString()).toBe(
      "2026-10-12T21:00:00.000Z",
    );
  });

  it("returns undefined for missing or invalid values", () => {
    expect(parseBlockDate(undefined)).toBeUndefined();
    expect(parseBlockDate(null)).toBeUndefined();
    expect(parseBlockDate("not a date")).toBeUndefined();
  });

  it("formats days without time and datetimes as ISO instants", () => {
    const date = new Date(2026, 0, 5, 9, 30);

    expect(formatBlockDate(date, true)).toBe("2026-01-05");
    expect(formatBlockDate(date, false)).toBe(date.toISOString());
  });

  it("compares days by calendar day and datetimes by instant", () => {
    const morning = new Date(2026, 0, 5, 9);
    const evening = new Date(2026, 0, 5, 21);

    expect(compareBlockDates(morning, evening, true)).toBe(0);
    expect(compareBlockDates(morning, evening, false)).toBeLessThan(0);
  });
});
