import { describe, expect, it } from "@effect/vitest";
import {
  isWeekend,
  memberDay,
  memberDayStart,
  memberLocalHour,
  membersDueForMorning,
  nextMorningDay,
} from "#memory/initiations/limits";

const FRIDAY_EVENING_UTC = new Date("2026-09-18T23:30:00.000Z");

const NIGHTLY_PASS_UTC = new Date("2026-09-17T05:45:00.000Z");

const PACIFIC_MORNING_UTC = new Date("2026-09-17T15:00:00.000Z");

const WARSAW_MORNING_UTC = new Date("2026-09-17T06:00:00.000Z");

describe("isWeekend", () => {
  it("knows the weekend from a local day", () => {
    expect(isWeekend("2026-09-18")).toBe(false);
    expect(isWeekend("2026-09-19")).toBe(true);
    expect(isWeekend("2026-09-20")).toBe(true);
    expect(isWeekend("2026-09-21")).toBe(false);
  });
});

describe("memberDay", () => {
  it("reads the day in the member's zone and falls back to UTC", () => {
    expect(memberDay({ now: FRIDAY_EVENING_UTC, timeZone: "Europe/Warsaw" })).toBe("2026-09-19");
    expect(memberDay({ now: FRIDAY_EVENING_UTC, timeZone: "America/Los_Angeles" })).toBe(
      "2026-09-18",
    );
    expect(memberDay({ now: FRIDAY_EVENING_UTC, timeZone: null })).toBe("2026-09-18");
  });
});

describe("memberDayStart", () => {
  it("starts the day in the member's zone", () => {
    expect(memberDayStart({ now: FRIDAY_EVENING_UTC, timeZone: "America/Los_Angeles" })).toEqual(
      new Date("2026-09-18T07:00:00.000Z"),
    );
    expect(memberDayStart({ now: FRIDAY_EVENING_UTC, timeZone: "Europe/Warsaw" })).toEqual(
      new Date("2026-09-18T22:00:00.000Z"),
    );
  });

  it("falls back to the UTC day for an unknown zone", () => {
    expect(memberDayStart({ now: FRIDAY_EVENING_UTC, timeZone: "Middle/Earth" })).toEqual(
      new Date("2026-09-18T00:00:00.000Z"),
    );
  });
});

describe("memberLocalHour", () => {
  it("reads the hour in the member's zone", () => {
    expect(memberLocalHour({ now: PACIFIC_MORNING_UTC, timeZone: "America/Los_Angeles" })).toBe(8);
    expect(memberLocalHour({ now: PACIFIC_MORNING_UTC, timeZone: "Europe/Warsaw" })).toBe(17);
    expect(memberLocalHour({ now: PACIFIC_MORNING_UTC, timeZone: "Asia/Tokyo" })).toBe(0);
    expect(memberLocalHour({ now: WARSAW_MORNING_UTC, timeZone: "Europe/Warsaw" })).toBe(8);
  });

  it("keeps a half-hour offset inside the eight o'clock hour", () => {
    expect(
      memberLocalHour({ now: new Date("2026-09-17T02:30:00.000Z"), timeZone: "Asia/Kolkata" }),
    ).toBe(8);
    expect(
      memberLocalHour({ now: new Date("2026-09-17T03:00:00.000Z"), timeZone: "Asia/Kolkata" }),
    ).toBe(8);
  });

  it("follows daylight saving on a twenty-three and a twenty-five hour day", () => {
    expect(
      memberLocalHour({
        now: new Date("2026-03-08T15:00:00.000Z"),
        timeZone: "America/Los_Angeles",
      }),
    ).toBe(8);
    expect(
      memberLocalHour({
        now: new Date("2026-03-08T16:00:00.000Z"),
        timeZone: "America/Los_Angeles",
      }),
    ).toBe(9);
    expect(
      memberLocalHour({
        now: new Date("2026-11-01T15:00:00.000Z"),
        timeZone: "America/Los_Angeles",
      }),
    ).toBe(7);
    expect(
      memberLocalHour({
        now: new Date("2026-11-01T16:00:00.000Z"),
        timeZone: "America/Los_Angeles",
      }),
    ).toBe(8);
  });

  it("falls back to the workspace morning zone for a missing or invalid zone", () => {
    expect(memberLocalHour({ now: PACIFIC_MORNING_UTC, timeZone: null })).toBe(8);
    expect(memberLocalHour({ now: PACIFIC_MORNING_UTC, timeZone: "Middle/Earth" })).toBe(8);
    expect(memberLocalHour({ now: WARSAW_MORNING_UTC, timeZone: null })).toBe(23);
  });
});

const MEMBERS = [
  { id: "member-pacific", timeZone: "America/Los_Angeles" },
  { id: "member-warsaw", timeZone: "Europe/Warsaw" },
  { id: "member-tokyo", timeZone: "Asia/Tokyo" },
  { id: "member-unknown-zone", timeZone: "Middle/Earth" },
  { id: "member-no-zone", timeZone: null },
];

describe("membersDueForMorning", () => {
  it("keeps only the members whose local morning is now", () => {
    expect(
      membersDueForMorning({ members: MEMBERS, now: PACIFIC_MORNING_UTC }).map(({ id }) => id),
    ).toStrictEqual(["member-pacific", "member-unknown-zone", "member-no-zone"]);
    expect(
      membersDueForMorning({ members: MEMBERS, now: WARSAW_MORNING_UTC }).map(({ id }) => id),
    ).toStrictEqual(["member-warsaw"]);
  });

  it("wakes every zone exactly once across a day of hourly scans", () => {
    const ticks = Array.from({ length: 24 }, (_, hour) => new Date(Date.UTC(2026, 8, 17, hour)));
    const opened = ticks.flatMap((now) =>
      membersDueForMorning({ members: MEMBERS, now }).map(({ id }) => id),
    );

    expect([...opened].sort()).toStrictEqual([...MEMBERS.map(({ id }) => id)].sort());
  });
});

describe("nextMorningDay", () => {
  it("lands the nightly pass on the day the member's next morning scan will read", () => {
    expect(nextMorningDay({ now: NIGHTLY_PASS_UTC, timeZone: "America/Los_Angeles" })).toBe(
      "2026-09-17",
    );
    expect(nextMorningDay({ now: NIGHTLY_PASS_UTC, timeZone: "Asia/Tokyo" })).toBe("2026-09-18");
    expect(nextMorningDay({ now: NIGHTLY_PASS_UTC, timeZone: "Asia/Kolkata" })).toBe("2026-09-18");
    expect(nextMorningDay({ now: NIGHTLY_PASS_UTC, timeZone: "Europe/Warsaw" })).toBe("2026-09-17");
  });

  it("falls back to the workspace morning zone for a missing or invalid zone", () => {
    expect(nextMorningDay({ now: NIGHTLY_PASS_UTC, timeZone: null })).toBe("2026-09-17");
    expect(nextMorningDay({ now: NIGHTLY_PASS_UTC, timeZone: "Middle/Earth" })).toBe("2026-09-17");
  });

  it("rolls over the month, the year, and a daylight saving day", () => {
    expect(
      nextMorningDay({
        now: new Date("2026-09-30T20:00:00.000Z"),
        timeZone: "America/Los_Angeles",
      }),
    ).toBe("2026-10-01");
    expect(
      nextMorningDay({
        now: new Date("2026-12-31T20:00:00.000Z"),
        timeZone: "America/Los_Angeles",
      }),
    ).toBe("2027-01-01");
    expect(
      nextMorningDay({
        now: new Date("2026-03-07T20:00:00.000Z"),
        timeZone: "America/Los_Angeles",
      }),
    ).toBe("2026-03-08");
  });
});
