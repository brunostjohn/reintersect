import { describe, expect, it } from "@effect/vitest";
import { computeWindow } from "@reintersect/chat-import";
import { Option } from "effect";
import { dayFileMayOverlap, tsToMs } from "./window.ts";

describe("tsToMs", () => {
  it("keeps millisecond precision without float drift", () => {
    expect(tsToMs("1760000000.123456")).toBe(1_760_000_000_123);
    expect(tsToMs("1760000000")).toBe(1_760_000_000_000);
    expect(tsToMs("1760000000.5")).toBe(1_760_000_000_500);
  });
});

describe("dayFileMayOverlap", () => {
  const window = computeWindow({
    newestDate: Option.some("2026-09-20"),
    fallbackMs: 0,
    windowDays: 30,
  });

  it("keeps the boundary days and one day either side of the padded window", () => {
    expect(dayFileMayOverlap("2026-08-22", window)).toBe(true);
    expect(dayFileMayOverlap("2026-08-21", window)).toBe(true);
    expect(dayFileMayOverlap("2026-08-20", window)).toBe(false);
    expect(dayFileMayOverlap("2026-09-20", window)).toBe(true);
    expect(dayFileMayOverlap("2026-09-21", window)).toBe(true);
    expect(dayFileMayOverlap("2026-09-22", window)).toBe(true);
    expect(dayFileMayOverlap("2026-09-23", window)).toBe(false);
  });
});
