import type { TimeFormat } from "./types.ts";
import { Option } from "effect";
import { afterEach, describe, expect, it } from "vitest";
import { calendarDayDiff, timeLabel } from "./time.ts";

const NOW = Date.parse("2026-10-04T12:00:00Z");

const LOCAL_NOON = new Date(2026, 9, 4, 12).getTime();

const DAY_MS = 86_400_000;

const stableOf = (datetime: string, format: TimeFormat) =>
  Option.getOrThrow(timeLabel({ datetime, format, now: NOW, hydrated: false })).label;

const relativeAt = (at: number) =>
  Option.getOrThrow(
    timeLabel({
      datetime: new Date(at).toISOString(),
      format: "relative",
      now: LOCAL_NOON,
      hydrated: true,
    }),
  ).label;

const relativeDay = (offset: number) => {
  const today = new Date(LOCAL_NOON);
  const datetime = new Date(
    Date.UTC(today.getFullYear(), today.getMonth(), today.getDate() + offset),
  )
    .toISOString()
    .slice(0, 10);

  return Option.getOrThrow(
    timeLabel({ datetime, format: "relative", now: LOCAL_NOON, hydrated: true }),
  ).label;
};

const auto = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });

const always = new Intl.RelativeTimeFormat(undefined, { numeric: "always" });

const RELATIVE_TIME_FORMAT = Intl.RelativeTimeFormat;

afterEach(() => {
  Object.defineProperty(Intl, "RelativeTimeFormat", {
    configurable: true,
    value: RELATIVE_TIME_FORMAT,
  });
});

describe("calendarDayDiff", () => {
  it("counts local calendar days, not elapsed hours", () => {
    const lateTonight = new Date(2026, 9, 4, 23, 59).getTime();
    const earlyTomorrow = new Date(2026, 9, 5, 0, 1).getTime();

    expect(calendarDayDiff({ at: earlyTomorrow, now: lateTonight, dateOnly: false })).toBe(1);
    expect(
      calendarDayDiff({ at: LOCAL_NOON - 14 * DAY_MS, now: LOCAL_NOON, dateOnly: false }),
    ).toBe(-14);
  });

  it("reads date-only values as midnight UTC of their date", () => {
    expect(calendarDayDiff({ at: Date.parse("2026-10-05"), now: LOCAL_NOON, dateOnly: true })).toBe(
      1,
    );
  });
});

describe("timeLabel", () => {
  it("formats a stable UTC label before hydration for every format", () => {
    expect(stableOf("2026-10-04T17:00:00Z", "datetime")).toBe("Oct 4, 2026, 5:00 PM UTC");
    expect(stableOf("2026-10-04T17:00:00Z", "relative")).toBe("Oct 4, 2026, 5:00 PM UTC");
    expect(stableOf("2026-10-04T17:00:00Z", "date")).toBe("Oct 4, 2026, UTC");
    expect(stableOf("2026-10-04T17:00:00Z", "time")).toBe("5:00 PM UTC");
  });

  it("shows a time alone only on the viewer's today", () => {
    expect(stableOf("2026-10-10T17:00:00Z", "time")).toBe("Oct 10, 2026, 5:00 PM UTC");
    expect(
      Option.getOrThrow(
        timeLabel({
          datetime: new Date(LOCAL_NOON + 2 * DAY_MS).toISOString(),
          format: "time",
          now: LOCAL_NOON,
          hydrated: true,
        }),
      ).label,
    ).toBe(
      new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(
        LOCAL_NOON + 2 * DAY_MS,
      ),
    );
  });

  it("keeps calendar dates on their own day whatever the zone", () => {
    expect(stableOf("2026-10-04", "datetime")).toBe("Oct 4, 2026");
    expect(stableOf("2026-10-04", "time")).toBe("Oct 4, 2026");
    expect(
      Option.getOrThrow(
        timeLabel({ datetime: "2026-10-04", format: "date", now: NOW, hydrated: false }),
      ).title,
    ).toBe("Sunday, October 4, 2026");
  });

  it("describes times on the same day in seconds, minutes and hours", () => {
    expect(relativeAt(LOCAL_NOON - 20_000)).toBe(auto.format(0, "second"));
    expect(relativeAt(LOCAL_NOON - 4 * 60_000)).toBe(auto.format(-4, "minute"));
    expect(relativeAt(LOCAL_NOON + 3 * 3_600_000)).toBe(auto.format(3, "hour"));
  });

  it("names neighbouring days and counts days within the week", () => {
    expect(relativeAt(LOCAL_NOON - DAY_MS)).toBe(auto.format(-1, "day"));
    expect(relativeAt(LOCAL_NOON + DAY_MS)).toBe(auto.format(1, "day"));
    expect(relativeAt(LOCAL_NOON - 3 * DAY_MS)).toBe(always.format(-3, "day"));
  });

  it("counts whole weeks and never says last week or next week", () => {
    expect(relativeAt(LOCAL_NOON - 14 * DAY_MS)).toBe("2 weeks ago");
    expect(relativeAt(LOCAL_NOON + 10 * DAY_MS)).toBe("in 1 week");
    expect(relativeAt(LOCAL_NOON - 7 * DAY_MS)).toBe(always.format(-1, "week"));
  });

  it("counts calendar months once the day of the month is reached, then years", () => {
    expect(relativeAt(new Date(2026, 8, 1, 12).getTime())).toBe(always.format(-1, "month"));
    expect(relativeAt(new Date(2026, 8, 5, 12).getTime())).toBe(always.format(-4, "week"));
    expect(relativeAt(new Date(2025, 9, 4, 12).getTime())).toBe(always.format(-1, "year"));
  });

  it("counts relative calendar dates in whole days", () => {
    expect(relativeDay(0)).toBe(auto.format(0, "day"));
    expect(relativeDay(1)).toBe(auto.format(1, "day"));
    expect(relativeDay(-9)).toBe(always.format(-1, "week"));
  });

  it("falls back to the local absolute label where the runtime has no relative formatter", () => {
    Object.defineProperty(Intl, "RelativeTimeFormat", { configurable: true, value: undefined });

    expect(relativeAt(LOCAL_NOON - 4 * 60_000)).toBe(
      new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(
        LOCAL_NOON - 4 * 60_000,
      ),
    );
  });

  it("rejects values that are not dates", () => {
    expect(
      Option.isNone(timeLabel({ datetime: "soon", format: "date", now: NOW, hydrated: true })),
    ).toBe(true);
  });
});
