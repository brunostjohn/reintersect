import { describe, expect, it } from "@effect/vitest";
import { Either, Schema } from "effect";
import { CALENDAR_PARTSTAT_RESPONSES, CalendarPartstat } from "#calls/rsvp";

describe("calendar PARTSTAT", () => {
  it("maps each calendar answer to an RSVP response", () => {
    expect(CALENDAR_PARTSTAT_RESPONSES).toStrictEqual({
      ACCEPTED: "going",
      TENTATIVE: "maybe",
      DECLINED: "declined",
    });
  });

  it("refuses answers that are not a decision", () => {
    const decode = Schema.decodeUnknownEither(CalendarPartstat);

    expect(Either.isLeft(decode("NEEDS-ACTION"))).toBe(true);
    expect(Either.isLeft(decode("DELEGATED"))).toBe(true);
    expect(decode("TENTATIVE")).toStrictEqual(Either.right("TENTATIVE"));
  });
});
