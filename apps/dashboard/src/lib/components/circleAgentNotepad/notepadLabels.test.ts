import { m } from "@reintersect/copy/messages";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  pastTimeLabel,
  routineCadenceLabel,
  routineNextRunLabel,
  routineScheduleLabel,
  shortDateLabel,
  timeZoneLabel,
  weekdayCadence,
} from "./notepadLabels";

const NINE_AM = 9 * 60;

const NOW = Date.UTC(2026, 9, 22, 12, 0, 0);

const HOUR_MS = 60 * 60 * 1000;

describe("weekdayCadence", () => {
  it("mirrors the backend's daily, weekdays and weekly split", () => {
    expect(weekdayCadence([0, 1, 2, 3, 4, 5, 6])).toBe("daily");
    expect(weekdayCadence([5, 4, 3, 2, 1])).toBe("weekdays");
    expect(weekdayCadence([1, 4])).toBe("weekly");
    expect(weekdayCadence([1, 2, 3, 4, 5, 6])).toBe("weekly");
  });
});

describe("routineCadenceLabel", () => {
  it("names each cadence with the run time", () => {
    expect(
      routineCadenceLabel({
        weekdays: [0, 1, 2, 3, 4, 5, 6],
        monthDay: null,
        minuteOfDay: NINE_AM,
      }),
    ).toBe(m.circle_agent_notepad_routine_daily({ time: "9:00 AM" }));
    expect(
      routineCadenceLabel({ weekdays: [1, 2, 3, 4, 5], monthDay: null, minuteOfDay: NINE_AM }),
    ).toBe(m.circle_agent_notepad_routine_weekdays({ time: "9:00 AM" }));
    expect(routineCadenceLabel({ weekdays: [], monthDay: 15, minuteOfDay: 17 * 60 + 30 })).toBe(
      m.circle_agent_notepad_routine_monthly({ day: 15, time: "5:30 PM" }),
    );
  });

  it("lists weekly days in week order with full names", () => {
    expect(routineCadenceLabel({ weekdays: [4, 1], monthDay: null, minuteOfDay: NINE_AM })).toBe(
      m.circle_agent_notepad_routine_weekly({ days: "Monday and Thursday", time: "9:00 AM" }),
    );
    expect(routineCadenceLabel({ weekdays: [5, 1, 3], monthDay: null, minuteOfDay: NINE_AM })).toBe(
      m.circle_agent_notepad_routine_weekly({
        days: "Monday, Wednesday, and Friday",
        time: "9:00 AM",
      }),
    );
  });
});

describe("routineScheduleLabel", () => {
  const routine = {
    weekdays: [5],
    monthDay: null,
    minuteOfDay: NINE_AM,
    timeZone: "Europe/London",
  };

  it("leaves the zone out when it matches the viewer's", () => {
    expect(routineScheduleLabel({ routine, viewerTimeZone: "Europe/London" })).toBe(
      routineCadenceLabel(routine),
    );
  });

  it("names the routine's zone when it differs from the viewer's", () => {
    expect(routineScheduleLabel({ routine, viewerTimeZone: "America/New_York" })).toBe(
      m.circle_agent_notepad_routine_in_zone({
        cadence: routineCadenceLabel(routine),
        timeZone: timeZoneLabel("Europe/London"),
      }),
    );
  });

  it("falls back to the raw zone name when Intl doesn't know it", () => {
    expect(timeZoneLabel("Not/AZone")).toBe("Not/AZone");
  });
});

describe("routineNextRunLabel", () => {
  it("formats the next run on the routine's own calendar", () => {
    const lateFridayUtc = Date.UTC(2026, 9, 23, 23, 30, 0);

    expect(routineNextRunLabel({ nextRunAt: lateFridayUtc, timeZone: "Asia/Tokyo" })).toEqual(
      Option.some(m.circle_agent_notepad_routine_next({ date: "Sat, Oct 24" })),
    );
    expect(routineNextRunLabel({ nextRunAt: lateFridayUtc, timeZone: "UTC" })).toEqual(
      Option.some(m.circle_agent_notepad_routine_next({ date: "Fri, Oct 23" })),
    );
  });

  it("is empty when nothing is scheduled", () => {
    expect(routineNextRunLabel({ nextRunAt: null, timeZone: "UTC" })).toEqual(Option.none());
  });
});

describe("date labels", () => {
  it("drops the year only within the current year", () => {
    expect(shortDateLabel({ at: Date.UTC(2026, 9, 30, 12), now: NOW })).toBe("Oct 30");
    expect(shortDateLabel({ at: Date.UTC(2027, 0, 4, 12), now: NOW })).toBe("Jan 4, 2027");
  });

  it("reads recent matches relatively and older ones as a date", () => {
    expect(pastTimeLabel({ at: NOW - 30 * 1000, now: NOW })).toBe("1 minute ago");
    expect(pastTimeLabel({ at: NOW - 2 * HOUR_MS, now: NOW })).toBe("2 hours ago");
    expect(pastTimeLabel({ at: NOW - 24 * HOUR_MS, now: NOW })).toBe("yesterday");
    expect(pastTimeLabel({ at: Date.UTC(2026, 9, 3, 12), now: NOW })).toBe("Oct 3");
  });
});
