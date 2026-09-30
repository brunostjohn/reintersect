import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { recipientCallTime } from "#calls/recipientTime";

const AT = new Date("2026-10-02T14:00:00.000Z");

describe("recipientCallTime", () => {
  it("shows the time once in the recipient's saved zone, with the zone's full name", () => {
    const label = recipientCallTime({ at: AT, timeZone: Option.some("Europe/Dublin") });

    expect(label).toMatch(/^Fri, Oct 2\b/);
    expect(label).toContain("3:00 PM Irish Standard Time");
    expect(label).not.toContain("UTC");
  });

  it("falls back to UTC when the recipient has no saved zone", () => {
    const label = recipientCallTime({ at: AT, timeZone: Option.none() });

    expect(label).toMatch(/^Fri, Oct 2\b/);
    expect(label).toContain("2:00 PM UTC");
  });
});
