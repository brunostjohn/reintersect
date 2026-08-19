import { describe, expect, it } from "vitest";
import { formatTimestamp, type TimestampFormat } from "./timestampFormat";

const currentTime = new Date(2026, 7, 18, 12);

const formatted = (time: Date, format: TimestampFormat = "relative", includeTime = false) =>
  formatTimestamp({ currentTime, format, includeTime, time }).time;

describe("formatTimestamp", () => {
  it("uses conversational relative labels until the timestamp is a day old", () => {
    expect(formatted(new Date(2026, 7, 18, 11, 59, 30))).toBe("just now");
    expect(formatted(new Date(2026, 7, 18, 11, 59))).toBe("a moment ago");
    expect(formatted(new Date(2026, 7, 18, 11, 55))).toBe("5 minutes ago");
    expect(formatted(new Date(2026, 7, 18, 11))).toBe("an hour ago");
    expect(formatted(new Date(2026, 7, 18, 7))).toBe("5 hours ago");
  });

  it("falls back to a concise calendar date with optional time", () => {
    expect(formatted(new Date(2026, 7, 10, 15, 30))).toBe("Aug 10");
    expect(formatted(new Date(2025, 11, 10, 15, 30))).toBe("Dec 10, 2025");
    expect(formatted(new Date(2026, 7, 10, 15, 30), "relative", true)).toBe("Aug 10 at 3:30PM");
    expect(formatted(new Date(2026, 7, 18, 15, 30), "date", true)).toBe("Aug 18 at 3:30PM");
  });

  it("uses compact elapsed labels for draft cards", () => {
    expect(formatted(new Date(2026, 7, 18, 11, 55), "compact")).toBe("5m");
    expect(formatted(new Date(2026, 7, 17, 12), "compact")).toBe("1d");
    expect(formatted(new Date(2026, 7, 11, 12), "compact")).toBe("1w");
    expect(formatted(new Date(2026, 6, 18, 12), "compact")).toBe("1mo");
  });
});
