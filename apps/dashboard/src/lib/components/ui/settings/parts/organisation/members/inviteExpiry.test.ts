import { Duration } from "effect";
import { describe, expect, it } from "vitest";
import { inviteExpiryLabel } from "./inviteExpiry";

const NOW = Date.parse("2026-10-12T09:00:00.000Z");
const HOUR = Duration.toMillis(Duration.hours(1));
const DAY = Duration.toMillis(Duration.days(1));

describe("invite expiry", () => {
  it("counts whole days while more than a day is left", () => {
    expect(inviteExpiryLabel(NOW + 3 * DAY, NOW)).toBe("Expires in 3 days");
    expect(inviteExpiryLabel(NOW + DAY + HOUR, NOW)).toBe("Expires in 2 days");
    expect(inviteExpiryLabel(NOW + DAY, NOW)).toBe("Expires in 1 day");
  });

  it("switches to hours inside the last day", () => {
    expect(inviteExpiryLabel(NOW + 5 * HOUR, NOW)).toBe("Expires in 5 hours");
    expect(inviteExpiryLabel(NOW + 10 * 60_000, NOW)).toBe("Expires in 1 hour");
  });

  it("says expired once the deadline passes", () => {
    expect(inviteExpiryLabel(NOW, NOW)).toBe("Expired");
    expect(inviteExpiryLabel(NOW - HOUR, NOW)).toBe("Expired");
  });
});
