import { describe, expect, it } from "vitest";
import { barScale, countUp, riseAt } from "./numeral";
import { COUNT_FROM_MS, COUNT_MS, TERRITORY_BAR_AT_MS } from "./timing";

describe("countUp", () => {
  it("holds at zero until the count starts, then lands on the value", () => {
    const value = 480;

    expect(countUp({ value, elapsedMs: COUNT_FROM_MS, reducedMotion: false })).toBe(0);

    const middle = countUp({
      value,
      elapsedMs: COUNT_FROM_MS + COUNT_MS / 4,
      reducedMotion: false,
    });

    expect(middle).toBeGreaterThan(0);
    expect(middle).toBeLessThan(value);
    expect(countUp({ value, elapsedMs: COUNT_FROM_MS + COUNT_MS, reducedMotion: false })).toBe(
      value,
    );
  });

  it("shows the final value at once in reduced motion", () => {
    expect(countUp({ value: 12, elapsedMs: 0, reducedMotion: true })).toBe(12);
  });
});

describe("riseAt", () => {
  it("starts hidden and lowered, then settles in place", () => {
    expect(riseAt({ atMs: 700, elapsedMs: 700, reducedMotion: false })).toEqual({
      opacity: 0,
      offsetPx: 6,
    });

    const halfway = riseAt({ atMs: 700, elapsedMs: 800, reducedMotion: false });

    expect(halfway.opacity).toBeGreaterThan(0);
    expect(halfway.opacity).toBeLessThan(1);
    expect(riseAt({ atMs: 700, elapsedMs: 2000, reducedMotion: false })).toEqual({
      opacity: 1,
      offsetPx: 0,
    });
  });

  it("is shown in place from the start in reduced motion", () => {
    expect(riseAt({ atMs: 700, elapsedMs: 0, reducedMotion: true })).toEqual({
      opacity: 1,
      offsetPx: 0,
    });
  });
});

describe("barScale", () => {
  it("waits for the bar moment, then fills to the share", () => {
    expect(barScale({ share: 0.4, elapsedMs: TERRITORY_BAR_AT_MS, reducedMotion: false })).toBe(0);
    expect(
      barScale({ share: 0.4, elapsedMs: TERRITORY_BAR_AT_MS + 2000, reducedMotion: false }),
    ).toBeCloseTo(0.4);
  });

  it("is full straight away in reduced motion", () => {
    expect(barScale({ share: 0.4, elapsedMs: 0, reducedMotion: true })).toBe(0.4);
  });
});
