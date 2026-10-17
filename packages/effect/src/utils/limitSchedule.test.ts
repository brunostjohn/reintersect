import type { SessionWindowEvidence } from "./limitSchedule";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { afterEach, vi } from "vitest";
import { splitZoneOffsetsLikeHermes } from "#testFixtures/hermesDateParts";
import { hasNoSessionWindow, nextWarmup, sendMinuteOfDay } from "./limitSchedule";

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

const WORKDAYS = [1, 2, 3, 4, 5];

const DUBLIN = "Europe/Dublin";

const LONDON = "Europe/London";

const NEW_YORK = "America/New_York";

const occurrence = (resetAt: string, sendAt: string, dayLocal: string) =>
  Option.some({ resetAt: new Date(resetAt), sendAt: new Date(sendAt), dayLocal });

const localClock = (instant: Date, timeZone: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(instant);

const LOS_ANGELES = "America/Los_Angeles";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("nextWarmup", () => {
  it.each([
    {
      resetMinute: 660,
      weekdays: WORKDAYS,
      timeZone: DUBLIN,
      after: "2026-10-07T03:00:00Z",
      expected: occurrence("2026-10-07T10:00:00Z", "2026-10-07T05:00:00Z", "2026-10-07"),
    },
    {
      resetMinute: 660,
      weekdays: WORKDAYS,
      timeZone: LOS_ANGELES,
      after: "2026-10-16T01:15:00Z",
      expected: occurrence("2026-10-16T18:00:00Z", "2026-10-16T13:00:00Z", "2026-10-16"),
    },
    {
      resetMinute: 150,
      weekdays: EVERY_DAY,
      timeZone: NEW_YORK,
      after: "2026-03-07T20:00:00Z",
      expected: occurrence("2026-03-08T07:30:00Z", "2026-03-08T02:30:00Z", "2026-03-08"),
    },
    {
      resetMinute: 90,
      weekdays: EVERY_DAY,
      timeZone: NEW_YORK,
      after: "2026-11-01T01:05:00Z",
      expected: occurrence("2026-11-01T06:30:00Z", "2026-11-01T01:30:00Z", "2026-11-01"),
    },
  ])(
    "finds the reset at $resetMinute in $timeZone when the engine splits the offset out of the zone name",
    ({ resetMinute, weekdays, timeZone, after, expected }) => {
      splitZoneOffsetsLikeHermes();

      expect(nextWarmup({ resetMinute, weekdays, timeZone, after: new Date(after) })).toStrictEqual(
        expected,
      );
    },
  );

  it("sends five hours before the next reset in the member's zone", () => {
    expect(
      nextWarmup({
        resetMinute: 660,
        weekdays: WORKDAYS,
        timeZone: DUBLIN,
        after: new Date("2026-10-07T03:00:00Z"),
      }),
    ).toStrictEqual(occurrence("2026-10-07T10:00:00Z", "2026-10-07T05:00:00Z", "2026-10-07"));
  });

  it("moves to tomorrow once today's send time has been reached", () => {
    expect(
      nextWarmup({
        resetMinute: 660,
        weekdays: WORKDAYS,
        timeZone: DUBLIN,
        after: new Date("2026-10-07T05:00:00Z"),
      }),
    ).toStrictEqual(occurrence("2026-10-08T10:00:00Z", "2026-10-08T05:00:00Z", "2026-10-08"));
  });

  it("skips days outside the chosen weekdays", () => {
    expect(
      nextWarmup({
        resetMinute: 660,
        weekdays: WORKDAYS,
        timeZone: DUBLIN,
        after: new Date("2026-10-09T05:00:00Z"),
      }),
    ).toStrictEqual(occurrence("2026-10-12T10:00:00Z", "2026-10-12T05:00:00Z", "2026-10-12"));
  });

  it("subtracts the window from the instant across New York's spring-forward night", () => {
    const warmup = Option.getOrThrow(
      nextWarmup({
        resetMinute: 360,
        weekdays: EVERY_DAY,
        timeZone: NEW_YORK,
        after: new Date("2026-03-07T12:00:00Z"),
      }),
    );

    expect(warmup).toStrictEqual({
      resetAt: new Date("2026-03-08T10:00:00Z"),
      sendAt: new Date("2026-03-08T05:00:00Z"),
      dayLocal: "2026-03-08",
    });
    expect(localClock(warmup.resetAt, NEW_YORK)).toBe("Sun 06:00");
    expect(localClock(warmup.sendAt, NEW_YORK)).toBe("Sun 00:00");
  });

  it("yields one occurrence per local day across New York's fall-back night", () => {
    const first = Option.getOrThrow(
      nextWarmup({
        resetMinute: 90,
        weekdays: EVERY_DAY,
        timeZone: NEW_YORK,
        after: new Date("2026-10-31T12:00:00Z"),
      }),
    );
    const second = Option.getOrThrow(
      nextWarmup({ resetMinute: 90, weekdays: EVERY_DAY, timeZone: NEW_YORK, after: first.sendAt }),
    );
    const third = Option.getOrThrow(
      nextWarmup({
        resetMinute: 90,
        weekdays: EVERY_DAY,
        timeZone: NEW_YORK,
        after: second.sendAt,
      }),
    );

    expect(first).toStrictEqual({
      resetAt: new Date("2026-11-01T05:30:00Z"),
      sendAt: new Date("2026-11-01T00:30:00Z"),
      dayLocal: "2026-11-01",
    });
    expect(second.resetAt).toStrictEqual(new Date("2026-11-02T06:30:00Z"));
    expect([first.dayLocal, second.dayLocal, third.dayLocal]).toStrictEqual([
      "2026-11-01",
      "2026-11-02",
      "2026-11-03",
    ]);
  });

  it("takes the repeated reset time's later instant when after falls inside the repeated hour", () => {
    expect(
      nextWarmup({
        resetMinute: 90,
        weekdays: EVERY_DAY,
        timeZone: NEW_YORK,
        after: new Date("2026-11-01T01:05:00Z"),
      }),
    ).toStrictEqual(occurrence("2026-11-01T06:30:00Z", "2026-11-01T01:30:00Z", "2026-11-01"));
  });

  it("starts the window before London springs forward", () => {
    expect(
      nextWarmup({
        resetMinute: 360,
        weekdays: EVERY_DAY,
        timeZone: LONDON,
        after: new Date("2026-03-28T12:00:00Z"),
      }),
    ).toStrictEqual(occurrence("2026-03-29T05:00:00Z", "2026-03-29T00:00:00Z", "2026-03-29"));
  });

  it("starts the window after London falls back", () => {
    expect(
      nextWarmup({
        resetMinute: 360,
        weekdays: EVERY_DAY,
        timeZone: LONDON,
        after: new Date("2026-10-24T12:00:00Z"),
      }),
    ).toStrictEqual(occurrence("2026-10-25T06:00:00Z", "2026-10-25T01:00:00Z", "2026-10-25"));
  });

  it("handles a half-hour offset zone", () => {
    expect(
      nextWarmup({
        resetMinute: 660,
        weekdays: WORKDAYS,
        timeZone: "Asia/Kolkata",
        after: new Date("2026-10-07T00:00:00Z"),
      }),
    ).toStrictEqual(occurrence("2026-10-07T05:30:00Z", "2026-10-07T00:30:00Z", "2026-10-07"));
  });

  it("sends the evening before for a reset before 05:00 and filters on the reset day", () => {
    const warmup = Option.getOrThrow(
      nextWarmup({
        resetMinute: 180,
        weekdays: WORKDAYS,
        timeZone: DUBLIN,
        after: new Date("2026-10-08T22:00:00Z"),
      }),
    );

    expect(warmup).toStrictEqual({
      resetAt: new Date("2026-10-12T02:00:00Z"),
      sendAt: new Date("2026-10-11T21:00:00Z"),
      dayLocal: "2026-10-12",
    });
    expect(localClock(warmup.resetAt, DUBLIN)).toBe("Mon 03:00");
    expect(localClock(warmup.sendAt, DUBLIN)).toBe("Sun 22:00");
  });

  it("moves a reset inside the spring-forward gap to the first valid instant after it", () => {
    const gap = Option.getOrThrow(
      nextWarmup({
        resetMinute: 150,
        weekdays: EVERY_DAY,
        timeZone: NEW_YORK,
        after: new Date("2026-03-07T20:00:00Z"),
      }),
    );
    const following = Option.getOrThrow(
      nextWarmup({ resetMinute: 150, weekdays: EVERY_DAY, timeZone: NEW_YORK, after: gap.sendAt }),
    );

    expect(gap).toStrictEqual({
      resetAt: new Date("2026-03-08T07:30:00Z"),
      sendAt: new Date("2026-03-08T02:30:00Z"),
      dayLocal: "2026-03-08",
    });
    expect(localClock(gap.resetAt, NEW_YORK)).toBe("Sun 03:30");
    expect(localClock(gap.sendAt, NEW_YORK)).toBe("Sat 21:30");
    expect(following).toStrictEqual({
      resetAt: new Date("2026-03-09T06:30:00Z"),
      sendAt: new Date("2026-03-09T01:30:00Z"),
      dayLocal: "2026-03-09",
    });
  });

  it("returns none for an invalid zone, weekday set or reset minute", () => {
    const after = new Date("2026-10-07T03:00:00Z");

    expect(
      nextWarmup({ resetMinute: 660, weekdays: WORKDAYS, timeZone: "Middle/Earth", after }),
    ).toStrictEqual(Option.none());
    expect(nextWarmup({ resetMinute: 660, weekdays: [], timeZone: DUBLIN, after })).toStrictEqual(
      Option.none(),
    );
    expect(nextWarmup({ resetMinute: 660, weekdays: [7], timeZone: DUBLIN, after })).toStrictEqual(
      Option.none(),
    );
    expect(
      nextWarmup({ resetMinute: 1440, weekdays: WORKDAYS, timeZone: DUBLIN, after }),
    ).toStrictEqual(Option.none());
    expect(
      nextWarmup({ resetMinute: -1, weekdays: WORKDAYS, timeZone: DUBLIN, after }),
    ).toStrictEqual(Option.none());
    expect(
      nextWarmup({ resetMinute: 660.5, weekdays: WORKDAYS, timeZone: DUBLIN, after }),
    ).toStrictEqual(Option.none());
  });
});

describe("sendMinuteOfDay", () => {
  it("derives the send time and whether it falls the day before", () => {
    expect(sendMinuteOfDay(660)).toStrictEqual({ minute: 360, dayBefore: false });
    expect(sendMinuteOfDay(180)).toStrictEqual({ minute: 1320, dayBefore: true });
    expect(sendMinuteOfDay(300)).toStrictEqual({ minute: 0, dayBefore: false });
  });
});

describe("hasNoSessionWindow", () => {
  const weeklyOnly: SessionWindowEvidence = {
    provider: "OpenAICodex",
    usageObservedAt: new Date("2026-10-07T05:00:00Z"),
    sessionUsedPercent: null,
    sessionResetsAt: null,
    weeklyUsedPercent: 12,
    weeklyResetsAt: new Date("2026-10-10T05:00:00Z"),
  };

  it("holds for an observed Codex plan with a weekly window and no five-hour window", () => {
    expect(hasNoSessionWindow(weeklyOnly)).toBe(true);
    expect(hasNoSessionWindow({ ...weeklyOnly, weeklyUsedPercent: null })).toBe(true);
    expect(hasNoSessionWindow({ ...weeklyOnly, weeklyResetsAt: null })).toBe(true);
  });

  it("only applies to Codex", () => {
    expect(hasNoSessionWindow({ ...weeklyOnly, provider: "AnthropicClaudeCode" })).toBe(false);
  });

  it("needs an observation and a weekly window", () => {
    expect(hasNoSessionWindow({ ...weeklyOnly, usageObservedAt: null })).toBe(false);
    expect(
      hasNoSessionWindow({ ...weeklyOnly, weeklyUsedPercent: null, weeklyResetsAt: null }),
    ).toBe(false);
  });

  it("does not apply once either five-hour field was reported", () => {
    expect(hasNoSessionWindow({ ...weeklyOnly, sessionUsedPercent: 0 })).toBe(false);
    expect(
      hasNoSessionWindow({ ...weeklyOnly, sessionResetsAt: new Date("2026-10-07T10:00:00Z") }),
    ).toBe(false);
  });
});
