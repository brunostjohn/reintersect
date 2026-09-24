import { describe, expect, it } from "vitest";
import { memberLocalDay } from "./localDay";

const BEFORE_UTC_MIDNIGHT = new Date("2026-03-01T23:30:00.000Z");
const AFTER_UTC_MIDNIGHT = new Date("2026-03-02T00:30:00.000Z");

describe("memberLocalDay", () => {
  it("reads the day in the member's zone across UTC midnight", () => {
    expect(memberLocalDay({ now: BEFORE_UTC_MIDNIGHT, timeZone: "Europe/Warsaw" })).toBe(
      "2026-03-02",
    );
    expect(memberLocalDay({ now: AFTER_UTC_MIDNIGHT, timeZone: "America/New_York" })).toBe(
      "2026-03-01",
    );
  });

  it("falls back to the UTC day when the zone is missing or invalid", () => {
    expect(memberLocalDay({ now: BEFORE_UTC_MIDNIGHT, timeZone: undefined })).toBe("2026-03-01");
    expect(memberLocalDay({ now: BEFORE_UTC_MIDNIGHT, timeZone: "Middle/Earth" })).toBe(
      "2026-03-01",
    );
  });
});
