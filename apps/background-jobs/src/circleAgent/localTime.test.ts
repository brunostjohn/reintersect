import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { localMinute, localTimeLabel, memberTimeZone, parseLocalTime } from "./localTime";

const DUBLIN = memberTimeZone("Europe/Dublin");

const AUTUMN_AFTERNOON = new Date("2026-09-29T15:05:00.000Z");

describe("memberTimeZone", () => {
  it("keeps a valid zone and falls back to UTC for a missing or unknown one", () => {
    expect(DUBLIN.id).toBe("Europe/Dublin");
    expect(memberTimeZone(null).id).toBe("UTC");
    expect(memberTimeZone("Mars/Olympus").id).toBe("UTC");
  });
});

describe("local time rendering", () => {
  it("renders the weekday and wall clock in the member's zone", () => {
    expect(localTimeLabel(AUTUMN_AFTERNOON, DUBLIN)).toContain("Tuesday");
    expect(localTimeLabel(AUTUMN_AFTERNOON, DUBLIN)).toContain("16:05");
    expect(localTimeLabel(AUTUMN_AFTERNOON, DUBLIN)).toContain("29 September 2026");
    expect(localMinute(AUTUMN_AFTERNOON, DUBLIN)).toBe("2026-09-29T16:05");
    expect(localMinute(AUTUMN_AFTERNOON, memberTimeZone(null))).toBe("2026-09-29T15:05");
  });
});

describe("parseLocalTime", () => {
  it("reads a wall clock time in the member's zone", () => {
    const parsed = parseLocalTime("2026-10-02T09:00", DUBLIN);

    expect(Option.map(parsed, (date) => date.toISOString())).toEqual(
      Option.some("2026-10-02T08:00:00.000Z"),
    );
  });

  it("follows the zone's offset across a daylight saving change", () => {
    const parsed = parseLocalTime("2026-11-02T09:00", DUBLIN);

    expect(Option.map(parsed, (date) => date.toISOString())).toEqual(
      Option.some("2026-11-02T09:00:00.000Z"),
    );
  });

  it("takes an explicit offset as absolute", () => {
    const parsed = parseLocalTime("2026-10-02T09:00:00+02:00", DUBLIN);

    expect(Option.map(parsed, (date) => date.toISOString())).toEqual(
      Option.some("2026-10-02T07:00:00.000Z"),
    );
  });

  it("refuses text that is not a date and time", () => {
    expect(Option.isNone(parseLocalTime("Friday morning", DUBLIN))).toBe(true);
    expect(Option.isNone(parseLocalTime("2026-13-40T09:00", DUBLIN))).toBe(true);
  });
});
