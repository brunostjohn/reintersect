/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { m } from "@reintersect/copy/messages";
import { describeStatusUntil, formatStatusTime, statusTimeSpan } from "./memberStatus";

jest.mock("@/lib/calendarTime", () => ({ CLOCK_HOUR_OPTIONS: {} }));

const at = (day: number, hour: number) => new Date(2026, 9, day, hour, 30).getTime();

const NOW = at(13, 9);

describe("statusTimeSpan", () => {
  it("uses the time alone for later today", () => {
    expect(statusTimeSpan(at(13, 18), NOW)).toBe("today");
  });

  it("uses the weekday within the next six days", () => {
    expect(statusTimeSpan(at(14, 8), NOW)).toBe("week");
    expect(statusTimeSpan(at(19, 23), NOW)).toBe("week");
  });

  it("uses the date from a week out, and for anything already past", () => {
    expect(statusTimeSpan(at(20, 8), NOW)).toBe("later");
    expect(statusTimeSpan(at(12, 18), NOW)).toBe("later");
  });
});

describe("describeStatusUntil", () => {
  it("says until when for a status that clears", () => {
    expect(describeStatusUntil(at(13, 18))).toBe(
      m.member_status_until({ time: formatStatusTime(at(13, 18)) }),
    );
  });

  it("says nothing for a status that never clears", () => {
    expect(describeStatusUntil(null)).toBeNull();
  });
});
