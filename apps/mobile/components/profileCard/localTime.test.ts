/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { Option } from "effect";
import { formatZonedTime, showsLocalTime } from "./localTime";

jest.mock("@/lib/calendarTime", () => ({ CLOCK_HOUR_OPTIONS: { hour12: false } }));

const gate = {
  memoryFacts: true,
  isSelf: false,
  timeZone: "Asia/Tokyo",
  viewerTimeZone: "Europe/London",
};

describe("showsLocalTime", () => {
  it("shows someone else's local time when memory facts are on and their zone differs", () => {
    expect(showsLocalTime(gate)).toBe(true);
  });

  it("hides it when memory facts are off, on your own card, or without a zone", () => {
    expect(showsLocalTime({ ...gate, memoryFacts: false })).toBe(false);
    expect(showsLocalTime({ ...gate, isSelf: true })).toBe(false);
    expect(showsLocalTime({ ...gate, timeZone: null })).toBe(false);
  });

  it("hides it when they share the viewer's zone", () => {
    expect(showsLocalTime({ ...gate, viewerTimeZone: "Asia/Tokyo" })).toBe(false);
  });

  it("still shows it when the viewer's zone is unknown", () => {
    expect(showsLocalTime({ ...gate, viewerTimeZone: null })).toBe(true);
  });
});

describe("formatZonedTime", () => {
  it("formats the time in the member's zone with the device clock setting", () => {
    const noonUtc = Date.UTC(2026, 9, 13, 12, 0);

    expect(Option.getOrNull(formatZonedTime({ time: noonUtc, timeZone: "Asia/Tokyo" }))).toBe(
      new Intl.DateTimeFormat(undefined, {
        hour: "numeric",
        minute: "2-digit",
        timeZone: "Asia/Tokyo",
        hour12: false,
      }).format(noonUtc),
    );
  });

  it("gives nothing for a zone the runtime doesn't know", () => {
    expect(Option.isNone(formatZonedTime({ time: 0, timeZone: "Mars/Olympus_Mons" }))).toBe(true);
  });
});
