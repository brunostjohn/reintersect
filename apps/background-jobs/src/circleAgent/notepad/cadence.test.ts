import { describe, expect, it } from "@effect/vitest";
import { DateTime, Either } from "effect";
import {
  ASK_FOR_TIME_ZONE_MESSAGE,
  nextRoutineRunAt,
  nextRunInZone,
  ONE_TIME_A_DAY_MESSAGE,
  resolveRoutineZone,
  routineCadenceKind,
  routineMinuteOfDay,
  routineScheduleLabel,
  UNKNOWN_TIME_ZONE_MESSAGE,
  UNREADABLE_ROUTINE_TIME_MESSAGE,
  weekdayNumbers,
} from "./cadence";

const MONDAY = 1;

const THURSDAY = 4;

const NINE_AM = 540;

const zone = (id: string) => DateTime.zoneUnsafeMakeNamed(id);

const nextRun = (slot: Parameters<typeof nextRunInZone>[0]["slot"], id: string, after: string) =>
  nextRunInZone({ slot, zone: zone(id), after: new Date(after) }).toISOString();

describe("nextRunInZone", () => {
  it("keeps a London Monday routine at 09:00 local across the October clock change", () => {
    const slot = { weekdays: [MONDAY], monthDay: null, minuteOfDay: NINE_AM };

    expect(nextRun(slot, "Europe/London", "2026-10-15T12:00:00.000Z")).toBe(
      "2026-10-19T08:00:00.000Z",
    );
    expect(nextRun(slot, "Europe/London", "2026-10-22T12:00:00.000Z")).toBe(
      "2026-10-26T09:00:00.000Z",
    );
  });

  it("runs strictly after the start, so a run at the start moves to the next week", () => {
    const slot = { weekdays: [MONDAY], monthDay: null, minuteOfDay: NINE_AM };

    expect(nextRun(slot, "Europe/London", "2026-10-19T08:00:00.000Z")).toBe(
      "2026-10-26T09:00:00.000Z",
    );
  });

  it("keeps a Los Angeles daily routine at 07:30 local when daylight time ends", () => {
    const slot = { weekdays: [0, 1, 2, 3, 4, 5, 6], monthDay: null, minuteOfDay: 450 };

    expect(nextRun(slot, "America/Los_Angeles", "2026-10-30T20:00:00.000Z")).toBe(
      "2026-10-31T14:30:00.000Z",
    );
    expect(nextRun(slot, "America/Los_Angeles", "2026-10-31T20:00:00.000Z")).toBe(
      "2026-11-01T15:30:00.000Z",
    );
  });

  it("keeps a Sydney monthly routine at 09:00 local when daylight time starts", () => {
    const slot = { weekdays: [], monthDay: 1, minuteOfDay: NINE_AM };

    expect(nextRun(slot, "Australia/Sydney", "2026-09-15T00:00:00.000Z")).toBe(
      "2026-09-30T23:00:00.000Z",
    );
    expect(nextRun(slot, "Australia/Sydney", "2026-10-02T00:00:00.000Z")).toBe(
      "2026-10-31T22:00:00.000Z",
    );
  });

  it("ignores weekdays on a monthly routine", () => {
    const slot = { weekdays: [THURSDAY], monthDay: 15, minuteOfDay: NINE_AM };

    expect(nextRun(slot, "Europe/London", "2026-10-01T00:00:00.000Z")).toBe(
      "2026-10-15T08:00:00.000Z",
    );
  });
});

describe("nextRoutineRunAt", () => {
  it("reads a stored routine in its own zone", () => {
    expect(
      nextRoutineRunAt({
        routine: {
          weekdays: [MONDAY],
          monthDay: null,
          minuteOfDay: NINE_AM,
          timeZone: "Europe/London",
        },
        after: new Date("2026-10-22T12:00:00.000Z"),
      })?.toISOString(),
    ).toBe("2026-10-26T09:00:00.000Z");
  });

  it("never falls back to UTC for a zone it cannot read", () => {
    expect(
      nextRoutineRunAt({
        routine: { weekdays: [MONDAY], monthDay: null, minuteOfDay: NINE_AM, timeZone: "Nowhere" },
        after: new Date("2026-10-22T12:00:00.000Z"),
      }),
    ).toBeNull();
  });
});

describe("routineMinuteOfDay", () => {
  it("reads 24-hour times", () => {
    expect(routineMinuteOfDay("09:00")).toEqual(Either.right(NINE_AM));
    expect(routineMinuteOfDay(" 9:05 ")).toEqual(Either.right(545));
    expect(routineMinuteOfDay("23:59")).toEqual(Either.right(1439));
  });

  it("refuses more than one time a day", () => {
    expect(routineMinuteOfDay("09:00 and 17:00")).toEqual(Either.left(ONE_TIME_A_DAY_MESSAGE));
    expect(routineMinuteOfDay("09:00,13:00")).toEqual(Either.left(ONE_TIME_A_DAY_MESSAGE));
  });

  it("refuses times it cannot read", () => {
    expect(routineMinuteOfDay("24:00")).toEqual(Either.left(UNREADABLE_ROUTINE_TIME_MESSAGE));
    expect(routineMinuteOfDay("09:60")).toEqual(Either.left(UNREADABLE_ROUTINE_TIME_MESSAGE));
    expect(routineMinuteOfDay("9am")).toEqual(Either.left(UNREADABLE_ROUTINE_TIME_MESSAGE));
  });
});

describe("resolveRoutineZone", () => {
  const zoneId = (resolved: ReturnType<typeof resolveRoutineZone>) =>
    Either.map(resolved, ({ zone: resolvedZone, explicit }) => ({ id: resolvedZone.id, explicit }));

  it("uses a named zone the asker passed", () => {
    expect(
      zoneId(resolveRoutineZone({ requested: "Australia/Sydney", askerTimeZone: "Europe/London" })),
    ).toEqual(Either.right({ id: "Australia/Sydney", explicit: true }));
  });

  it("refuses an unknown zone instead of guessing", () => {
    expect(
      resolveRoutineZone({ requested: "Mars/Olympus", askerTimeZone: "Europe/London" }),
    ).toEqual(Either.left(UNKNOWN_TIME_ZONE_MESSAGE));
  });

  it("falls back to the asker's zone", () => {
    expect(
      zoneId(resolveRoutineZone({ requested: undefined, askerTimeZone: "America/Los_Angeles" })),
    ).toEqual(Either.right({ id: "America/Los_Angeles", explicit: false }));
  });

  it("asks for a zone and never defaults to UTC", () => {
    expect(resolveRoutineZone({ requested: undefined, askerTimeZone: null })).toEqual(
      Either.left(ASK_FOR_TIME_ZONE_MESSAGE),
    );
    expect(resolveRoutineZone({ requested: undefined, askerTimeZone: "Not/AZone" })).toEqual(
      Either.left(ASK_FOR_TIME_ZONE_MESSAGE),
    );
  });
});

describe("routine labels", () => {
  it("names weekly, daily, weekday and monthly schedules", () => {
    expect(
      routineScheduleLabel({ weekdays: [THURSDAY, MONDAY], monthDay: null, minuteOfDay: NINE_AM }),
    ).toBe("Mondays and Thursdays at 09:00");
    expect(routineScheduleLabel({ weekdays: [1, 3, 5], monthDay: null, minuteOfDay: 1050 })).toBe(
      "Mondays, Wednesdays and Fridays at 17:30",
    );
    expect(
      routineScheduleLabel({ weekdays: [0, 1, 2, 3, 4, 5, 6], monthDay: null, minuteOfDay: 450 }),
    ).toBe("Every day at 07:30");
    expect(
      routineScheduleLabel({ weekdays: [1, 2, 3, 4, 5], monthDay: null, minuteOfDay: NINE_AM }),
    ).toBe("Every weekday at 09:00");
    expect(routineScheduleLabel({ weekdays: [], monthDay: 1, minuteOfDay: 0 })).toBe(
      "Day 1 of every month at 00:00",
    );
  });

  it("classifies the cadence for analytics", () => {
    expect(routineCadenceKind({ weekdays: [0, 1, 2, 3, 4, 5, 6], monthDay: null })).toBe("daily");
    expect(routineCadenceKind({ weekdays: [5, 4, 3, 2, 1], monthDay: null })).toBe("weekdays");
    expect(routineCadenceKind({ weekdays: [MONDAY], monthDay: null })).toBe("weekly");
    expect(routineCadenceKind({ weekdays: [], monthDay: 28 })).toBe("monthly");
  });

  it("maps weekday names to Sunday-first numbers without duplicates", () => {
    expect(weekdayNumbers(["thursday", "sunday", "thursday", "monday"])).toEqual([0, 1, 4]);
  });
});
