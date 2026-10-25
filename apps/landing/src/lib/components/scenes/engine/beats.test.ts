import { describe, expect, it } from "vitest";
import { beatFills, beatIndexAt, settledElapsedAt } from "./beats";

const BEATS = [
  { id: "question", at: 0, settledAt: 400 },
  { id: "hint", at: 1400, settledAt: 2200 },
  { id: "source", at: 2550 },
];

describe("scene beats", () => {
  it("finds the beat a playhead sits in", () => {
    expect(beatIndexAt(BEATS, 0)).toBe(0);
    expect(beatIndexAt(BEATS, 1399)).toBe(0);
    expect(beatIndexAt(BEATS, 1400)).toBe(1);
    expect(beatIndexAt(BEATS, 9000)).toBe(2);
  });

  it("steps reduced motion through settled frames and ends on the finished frame", () => {
    expect(settledElapsedAt({ beats: BEATS, index: 0, durationMs: 3500 })).toBe(400);
    expect(settledElapsedAt({ beats: BEATS, index: 1, durationMs: 3500 })).toBe(2200);
    expect(settledElapsedAt({ beats: BEATS, index: 2, durationMs: 3500 })).toBe(3500);
  });

  it("falls back to just before the next beat without a settled time", () => {
    const beats = [
      { id: "a", at: 0 },
      { id: "b", at: 1000 },
    ];

    expect(settledElapsedAt({ beats, index: 0, durationMs: 2000 })).toBe(999);
  });

  it("fills beats from the playhead, or up to the selected beat under reduced motion", () => {
    expect(
      beatFills({ beats: BEATS, elapsedMs: 700, durationMs: 3500, settledIndex: null }),
    ).toEqual([0.5, 0, 0]);
    expect(beatFills({ beats: BEATS, elapsedMs: 0, durationMs: 3500, settledIndex: 1 })).toEqual([
      1, 1, 0,
    ]);
  });
});
