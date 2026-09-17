import { describe, expect, it } from "vitest";
import { localDateFor, observedOnFor } from "./observedOn";

const LATE_UTC = new Date("2026-09-15T23:30:00.000Z");

describe("observedOnFor", () => {
  it("keeps UTC when no time zone is known", () => {
    expect(observedOnFor(LATE_UTC, undefined)).toBe("2026-09-15T23:30:00.000Z");
  });

  it("renders the wall clock and offset of the member's zone", () => {
    expect(observedOnFor(LATE_UTC, "Europe/Lisbon")).toBe("2026-09-16T00:30:00+01:00");
    expect(observedOnFor(LATE_UTC, "America/Los_Angeles")).toBe("2026-09-15T16:30:00-07:00");
    expect(localDateFor(LATE_UTC, "Europe/Lisbon")).toBe("2026-09-16");
  });

  it("falls back to UTC for a zone Intl does not know", () => {
    expect(observedOnFor(LATE_UTC, "Mars/Olympus")).toBe("2026-09-15T23:30:00.000Z");
  });
});
