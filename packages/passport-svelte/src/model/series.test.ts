import { describe, expect, it } from "vitest";
import { mulberry32 } from "#fixtures/seededRandom.ts";
import { DAY_MS, WEEK_MS } from "./constants";
import { formatMonthYear, formatNumeral, formatWeekDate } from "./format";
import {
  countAtOrBefore,
  cumulativeByWeek,
  decisionSeries,
  mondayOf,
  sortedTimes,
  weekIndexAt,
  weeksBetween,
} from "./series";

const MONDAY = Date.UTC(2026, 9, 5);

describe("weeks", () => {
  it("snaps any instant to its Monday 00:00 UTC", () => {
    expect(mondayOf(Date.UTC(2026, 9, 7, 15, 30))).toBe(MONDAY);
    expect(mondayOf(MONDAY)).toBe(MONDAY);
    expect(mondayOf(MONDAY - 1)).toBe(MONDAY - WEEK_MS);
    expect(mondayOf(Date.UTC(2026, 9, 11, 23, 59))).toBe(MONDAY);
  });

  it("lists every Monday from the start week to the end week", () => {
    const weeks = weeksBetween(MONDAY + 3 * DAY_MS, MONDAY + 3 * WEEK_MS + DAY_MS);

    expect([...weeks]).toEqual([0, 1, 2, 3].map((offset) => MONDAY + offset * WEEK_MS));
    expect([...weeks].every((week) => new Date(week).getUTCDay() === 1)).toBe(true);
    expect([...weeksBetween(MONDAY, MONDAY)]).toEqual([MONDAY]);
  });

  it("finds the week containing an instant", () => {
    const weeks = weeksBetween(MONDAY, MONDAY + 2 * WEEK_MS);

    expect(weekIndexAt(weeks, MONDAY - 1)).toBe(0);
    expect(weekIndexAt(weeks, MONDAY + WEEK_MS)).toBe(1);
    expect(weekIndexAt(weeks, MONDAY + 5 * WEEK_MS)).toBe(2);
  });
});

describe("countAtOrBefore", () => {
  it("matches a linear count on random sorted data", () => {
    const random = mulberry32(42);
    const sorted = sortedTimes(Array.from({ length: 257 }, () => Math.floor(random() * 1000)));
    const probes = Array.from({ length: 200 }, () => Math.floor(random() * 1100) - 50);

    for (const probe of probes) {
      expect(countAtOrBefore(sorted, probe)).toBe(sorted.filter((value) => value <= probe).length);
    }

    expect(countAtOrBefore(new Float64Array(), 10)).toBe(0);
  });
});

describe("series", () => {
  it("accumulates first-seen times per week, monotonic and ending at the total", () => {
    const weeks = weeksBetween(MONDAY, MONDAY + 3 * WEEK_MS);
    const times = sortedTimes([
      MONDAY - DAY_MS,
      MONDAY + DAY_MS,
      MONDAY + WEEK_MS,
      MONDAY + 3 * WEEK_MS + 2 * DAY_MS,
    ]);

    expect([...cumulativeByWeek(weeks, times)]).toEqual([2, 3, 3, 4]);
  });

  it("makes decision weeks cumulative and clamps weeks outside the timeline", () => {
    const weeks = weeksBetween(MONDAY, MONDAY + 2 * WEEK_MS);
    const series = decisionSeries(weeks, [
      { weekStart: MONDAY - WEEK_MS, shaped: 1, owned: 0, kept: 0 },
      { weekStart: MONDAY + WEEK_MS, shaped: 2, owned: 1, kept: 1 },
      { weekStart: MONDAY + 4 * WEEK_MS, shaped: 0, owned: 3, kept: 0 },
    ]);

    expect([...series.shaped]).toEqual([1, 3, 3]);
    expect([...series.owned]).toEqual([0, 1, 4]);
    expect([...series.kept]).toEqual([0, 1, 1]);
  });
});

describe("format", () => {
  it("formats dates in UTC and numerals without fractions", () => {
    expect(formatMonthYear(Date.UTC(2024, 2, 1))).toMatch(/2024/);
    expect(formatWeekDate(MONDAY)).toMatch(/5/);
    expect(formatNumeral(1204.4)).toBe(new Intl.NumberFormat().format(1204));
  });
});
