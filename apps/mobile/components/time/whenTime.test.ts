/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { m } from "@reintersect/copy/messages";
import { calendarDate, clockTime } from "@/lib/calendarTime";
import { formatWhen, parseWhen } from "./whenTime";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../../../../packages/effect/src/schema/activityHome"),
);

const NOW = new Date(2026, 8, 27, 14, 17, 0, 0).getTime();

const MINUTE = 60_000;

const HOUR = 60 * MINUTE;

const DAY = 24 * HOUR;

const MONTH = { now: NOW, maxMs: 30 * DAY };

const WEEKDAY = new Intl.DateTimeFormat(undefined, { weekday: "short" });

const DATE = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

const at = (hours: number, minutes = 0, dayOffset = 0) =>
  new Date(2026, 8, 27 + dayOffset, hours, minutes, 0, 0).getTime();

describe("parseWhen", () => {
  it("reads nothing from an empty field", () => {
    expect(parseWhen("", MONTH)).toEqual({ status: "empty" });
    expect(parseWhen("   ", MONTH)).toEqual({ status: "empty" });
  });

  it.each([
    ["15", 15 * MINUTE],
    ["in 15", 15 * MINUTE],
    ["30 min", 30 * MINUTE],
    ["for 20 minutes", 20 * MINUTE],
    ["2h", 2 * HOUR],
    ["in 2h", 2 * HOUR],
    ["in 2 hours", 2 * HOUR],
    ["back in 2h", 2 * HOUR],
    ["1.5h", 90 * MINUTE],
    ["3 days", 3 * DAY],
    ["in 2d", 2 * DAY],
    ["1w", 7 * DAY],
  ])("reads the duration %s from now", (input, offset) => {
    expect(parseWhen(input, MONTH)).toEqual({ status: "ready", untilMs: NOW + offset });
  });

  it("reads a bare hour after until or at as its next occurrence", () => {
    expect(parseWhen("until 5", MONTH)).toEqual({ status: "ready", untilMs: at(17) });
    expect(parseWhen("at 9", MONTH)).toEqual({ status: "ready", untilMs: at(21) });
    expect(parseWhen("till 11", MONTH)).toEqual({ status: "ready", untilMs: at(23) });
  });

  it("rolls a bare hour that already passed today over to tomorrow", () => {
    expect(parseWhen("until 14", MONTH)).toEqual({ status: "ready", untilMs: at(14, 0, 1) });
  });

  it("reads a day and time through the natural language parser", () => {
    expect(parseWhen("tomorrow 9am", MONTH)).toEqual({ status: "ready", untilMs: at(9, 0, 1) });
    expect(parseWhen("3:30pm", MONTH)).toEqual({ status: "ready", untilMs: at(15, 30) });
    expect(parseWhen("until friday 5pm", MONTH)).toEqual({
      status: "ready",
      untilMs: at(17, 0, 5),
    });
  });

  it("puts a day without a time at nine in the morning", () => {
    expect(parseWhen("tomorrow", MONTH)).toEqual({ status: "ready", untilMs: at(9, 0, 1) });
    expect(parseWhen("next friday", MONTH)).toEqual({ status: "ready", untilMs: at(9, 0, 5) });
    expect(parseWhen("until Friday", MONTH)).toEqual({ status: "ready", untilMs: at(9, 0, 5) });
  });

  it("keeps the part of the day a phrase implies", () => {
    expect(parseWhen("tomorrow evening", MONTH)).toEqual({
      status: "ready",
      untilMs: at(20, 0, 1),
    });
  });

  it("refuses a time that is not ahead of now", () => {
    expect(parseWhen("in 0", MONTH)).toEqual({ status: "past", untilMs: NOW });
    expect(parseWhen("0 min", MONTH)).toEqual({ status: "past", untilMs: NOW });
  });

  it("refuses a time past the site's maximum but says when it read", () => {
    expect(parseWhen("in 31 days", MONTH)).toEqual({ status: "tooFar", untilMs: NOW + 31 * DAY });
    expect(parseWhen("until 9", { now: NOW, maxMs: 4 * HOUR })).toEqual({
      status: "tooFar",
      untilMs: at(21),
    });
  });

  it("accepts the last moment of the window", () => {
    expect(parseWhen("30 days", MONTH)).toEqual({ status: "ready", untilMs: NOW + 30 * DAY });
  });

  it("says when it cannot read the text", () => {
    expect(parseWhen("whenever", MONTH)).toEqual({ status: "unparsed" });
    expect(parseWhen("after lunch", MONTH)).toEqual({ status: "unparsed" });
  });
});

describe("formatWhen", () => {
  it("names today and tomorrow with the device clock time", () => {
    expect(formatWhen(at(17), NOW)).toBe(m.common_time_when_today({ time: clockTime(at(17)) }));
    expect(formatWhen(at(9, 0, 1), NOW)).toBe(
      m.common_time_when_tomorrow({ time: clockTime(at(9, 0, 1)) }),
    );
  });

  it("names the weekday within the week, then the date", () => {
    expect(formatWhen(at(9, 0, 5), NOW)).toBe(
      m.common_time_when_day({ day: WEEKDAY.format(at(9, 0, 5)), time: clockTime(at(9, 0, 5)) }),
    );
    expect(formatWhen(at(9, 0, 27), NOW)).toBe(
      m.common_time_when_day({ day: DATE.format(at(9, 0, 27)), time: clockTime(at(9, 0, 27)) }),
    );
  });

  it("adds the year when the time lands in another one", () => {
    const nextYear = new Date(2027, 0, 5, 9).getTime();

    expect(formatWhen(nextYear, NOW)).toBe(
      m.common_time_when_day({ day: calendarDate(nextYear), time: clockTime(nextYear) }),
    );
  });
});
