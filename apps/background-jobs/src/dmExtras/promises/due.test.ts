import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { localStamp, resolveDue } from "./due.ts";

const MESSAGE_AT = Date.parse("2026-10-12T09:00:00.000Z");

describe("resolveDue", () => {
  it("reads the date and time in the owner's time zone", () => {
    expect(
      resolveDue({
        due: { date: "2026-10-16", time: "15:30" },
        timeZone: "Europe/Dublin",
        messageAtMs: MESSAGE_AT,
      }),
    ).toStrictEqual(Option.some(new Date("2026-10-16T14:30:00.000Z")));
  });

  it("uses the end of the working day when only a day was given", () => {
    expect(
      resolveDue({
        due: { date: "2026-10-16", time: null },
        timeZone: "America/New_York",
        messageAtMs: MESSAGE_AT,
      }),
    ).toStrictEqual(Option.some(new Date("2026-10-16T21:00:00.000Z")));
  });

  it("falls back to UTC without a time zone", () => {
    expect(
      resolveDue({
        due: { date: "2026-10-13", time: "08:00" },
        timeZone: null,
        messageAtMs: MESSAGE_AT,
      }),
    ).toStrictEqual(Option.some(new Date("2026-10-13T08:00:00.000Z")));
  });

  it("drops a due time before the message", () => {
    expect(
      resolveDue({
        due: { date: "2026-10-11", time: "09:00" },
        timeZone: null,
        messageAtMs: MESSAGE_AT,
      }),
    ).toStrictEqual(Option.none());
  });

  it("drops a due time more than a year out", () => {
    expect(
      resolveDue({
        due: { date: "2027-11-01", time: "09:00" },
        timeZone: null,
        messageAtMs: MESSAGE_AT,
      }),
    ).toStrictEqual(Option.none());
  });
});

describe("localStamp", () => {
  it("shows the weekday and local time the model works dates out from", () => {
    expect(localStamp(MESSAGE_AT, "Europe/Dublin")).toBe("Mon 2026-10-12 10:00");
    expect(localStamp(MESSAGE_AT, null)).toBe("Mon 2026-10-12 09:00");
  });
});
