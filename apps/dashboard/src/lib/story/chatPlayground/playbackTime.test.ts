import { describe, expect, it } from "vitest";
import { formatPlaybackOffset } from "./playbackTime";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe("formatPlaybackOffset", () => {
  it("prints minutes and seconds below an hour", () => {
    expect(formatPlaybackOffset(0)).toBe("0:00");
    expect(formatPlaybackOffset(5 * SECOND + 900)).toBe("0:05");
    expect(formatPlaybackOffset(59 * MINUTE + 59 * SECOND)).toBe("59:59");
  });

  it("prints hours and minutes from an hour up to a day", () => {
    expect(formatPlaybackOffset(HOUR)).toBe("1h 0m");
    expect(formatPlaybackOffset(23 * HOUR + 59 * MINUTE + 59 * SECOND)).toBe("23h 59m");
  });

  it("prints days and hours from a day up", () => {
    expect(formatPlaybackOffset(DAY)).toBe("1d 0h");
    expect(formatPlaybackOffset(4332 * MINUTE + 15 * SECOND)).toBe("3d 0h");
    expect(formatPlaybackOffset(7462 * MINUTE + 38 * SECOND)).toBe("5d 4h");
  });
});
