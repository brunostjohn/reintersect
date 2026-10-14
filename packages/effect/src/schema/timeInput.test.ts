import { describe, expect, it } from "@effect/vitest";
import { Duration, Schema } from "effect";
import { isFutureWithin, TimeInputSourceSchema } from "./timeInput";

const NOW = Date.parse("2026-10-12T10:00:00.000Z");

const DAY = Duration.toMillis(Duration.days(1));

describe("isFutureWithin", () => {
  it("accepts a time ahead of now and inside the window, including its last moment", () => {
    expect(isFutureWithin({ until: NOW + 1, now: NOW, max: Duration.days(30) })).toBe(true);
    expect(isFutureWithin({ until: NOW + 30 * DAY, now: NOW, max: Duration.days(30) })).toBe(true);
  });

  it("refuses now itself and anything before it", () => {
    expect(isFutureWithin({ until: NOW, now: NOW, max: Duration.days(30) })).toBe(false);
    expect(isFutureWithin({ until: NOW - 60_000, now: NOW, max: Duration.days(30) })).toBe(false);
  });

  it("refuses a time past the window", () => {
    expect(isFutureWithin({ until: NOW + 30 * DAY + 1, now: NOW, max: Duration.days(30) })).toBe(
      false,
    );
  });

  it("reads a plain number as milliseconds", () => {
    expect(isFutureWithin({ until: NOW + 4000, now: NOW, max: 5000 })).toBe(true);
    expect(isFutureWithin({ until: NOW + 6000, now: NOW, max: 5000 })).toBe(false);
  });
});

describe("TimeInputSourceSchema", () => {
  it("knows only presets and typed times", () => {
    expect(Schema.is(TimeInputSourceSchema)("typed")).toBe(true);
    expect(Schema.is(TimeInputSourceSchema)("agent")).toBe(false);
  });
});
