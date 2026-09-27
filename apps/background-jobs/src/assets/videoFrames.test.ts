import { describe, expect, it } from "@effect/vitest";
import { keyframeTimes, VIDEO_KEYFRAME_MAX } from "#assets/videoFrames";

describe("keyframeTimes", () => {
  it.each([
    { fromMs: 0, toMs: 0, expected: [] },
    { fromMs: 10_000, toMs: 5000, expected: [] },
    { fromMs: 0, toMs: 3000, expected: [1500] },
    { fromMs: 0, toMs: 5000, expected: [2500] },
    { fromMs: 0, toMs: 10_000, expected: [2500, 7500] },
    { fromMs: 0, toMs: 12_000, expected: [3000, 9000] },
    { fromMs: 60_000, toMs: 75_000, expected: [62_500, 67_500, 72_500] },
    { fromMs: 0, toMs: 30_000, expected: [2500, 7500, 12_500, 17_500, 22_500, 27_500] },
    { fromMs: 0, toMs: 600_000, expected: [50_000, 150_000, 250_000, 350_000, 450_000, 550_000] },
    { fromMs: 0, toMs: 1001, expected: [500] },
  ])("samples $fromMs..$toMs", ({ fromMs, toMs, expected }) => {
    expect(keyframeTimes({ fromMs, toMs, max: VIDEO_KEYFRAME_MAX })).toEqual(expected);
  });

  it("respects a smaller max", () => {
    expect(keyframeTimes({ fromMs: 0, toMs: 60_000, max: 2 })).toEqual([15_000, 45_000]);
  });
});
