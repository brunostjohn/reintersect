import { m } from "@reintersect/copy/messages";
import { describe, expect, it } from "vitest";
import { storyHistoryDayLabel, storyHistoryPeriodLabel } from "./storyHistoryDates";

const NOW = new Date(2026, 9, 25, 15, 0).getTime();

const CLOCK = { now: NOW, locale: "en-GB" };

const at = (month: number, day: number, year = 2026) =>
  new Date(year, month - 1, day, 9, 30).getTime();

const period = (
  level: "day" | "month" | "quarter" | "year" | "years",
  month = 10,
  year = 2026,
) => ({
  level,
  year,
  month,
  day: 1,
  lastYear: level === "years" ? year + 1 : year,
});

describe("storyHistoryDayLabel", () => {
  it("names today and yesterday", () => {
    expect(storyHistoryDayLabel(at(10, 25), CLOCK)).toBe(m.stories_page_history_today());
    expect(storyHistoryDayLabel(at(10, 24), CLOCK)).toBe(m.stories_page_history_yesterday());
  });

  it("uses the weekday inside the last week", () => {
    expect(storyHistoryDayLabel(at(10, 21), CLOCK)).toBe("Wed");
    expect(storyHistoryDayLabel(at(10, 19), CLOCK)).toBe("Mon");
  });

  it("falls back to the day and month, with the year only when it isn't this year", () => {
    expect(storyHistoryDayLabel(at(10, 16), CLOCK)).toBe("16 Oct");
    expect(storyHistoryDayLabel(at(12, 3, 2025), CLOCK)).toBe("3 Dec 2025");
  });
});

describe("storyHistoryPeriodLabel", () => {
  it("labels folded periods without a day", () => {
    expect(storyHistoryPeriodLabel(period("month"), CLOCK)).toBe("Oct");
    expect(storyHistoryPeriodLabel(period("month", 11, 2025), CLOCK)).toBe("Nov 2025");
    expect(storyHistoryPeriodLabel(period("quarter", 7), CLOCK)).toBe(
      m.stories_page_history_quarter({ quarter: "3" }),
    );
    expect(storyHistoryPeriodLabel(period("year", 1, 2025), CLOCK)).toBe("2025");
    expect(storyHistoryPeriodLabel(period("years", 1, 2024), CLOCK)).toBe(
      m.stories_page_history_years({ from: "2024", to: "2025" }),
    );
  });

  it("labels a dated day the same way as any other day", () => {
    expect(storyHistoryPeriodLabel({ ...period("day"), day: 24 }, CLOCK)).toBe(
      m.stories_page_history_yesterday(),
    );
  });
});
