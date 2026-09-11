import { describe, expect, it } from "vitest";
import {
  CAMERA_TRAVEL_MS,
  cameraEase,
  cssEase,
  PANE_TRAVEL_MS,
} from "$lib/components/homepage/chapter-timeline-shared";
import {
  MAX_PANE_SPEED_PX_PER_MS,
  paneTravelDurationMs,
  paneTravelProgress,
  STRETCHED_PANE_SPEED_PX_PER_MS,
  TIMELINE_PANE_REACH_PX,
} from "./pane-travel";

const CEILING_MS = PANE_TRAVEL_MS + CAMERA_TRAVEL_MS;

describe("distance aware pane travel duration", () => {
  it("holds the timeline duration until the stretched speed asks for more", () => {
    expect(paneTravelDurationMs(0)).toBe(PANE_TRAVEL_MS);
    expect(paneTravelDurationMs(120)).toBe(PANE_TRAVEL_MS);
    expect(paneTravelDurationMs(TIMELINE_PANE_REACH_PX)).toBe(PANE_TRAVEL_MS);
    expect(paneTravelDurationMs(PANE_TRAVEL_MS * STRETCHED_PANE_SPEED_PX_PER_MS)).toBe(
      PANE_TRAVEL_MS,
    );
  });

  it("stretches a mid distance between the floor and the ceiling", () => {
    const duration = paneTravelDurationMs(1233);
    expect(duration).toBeGreaterThan(PANE_TRAVEL_MS);
    expect(duration).toBeLessThan(CEILING_MS);
    expect(duration).toBeCloseTo(1233 / STRETCHED_PANE_SPEED_PX_PER_MS, 6);
  });

  it("holds the longest demo travel within the camera settle window", () => {
    const duration = paneTravelDurationMs(1646);
    expect(duration).toBeLessThanOrEqual(CEILING_MS);
    expect(duration).toBeCloseTo(633.08, 2);
  });

  it("never exceeds the ceiling and ignores the sign of the distance", () => {
    expect(paneTravelDurationMs(2600)).toBe(CEILING_MS);
    expect(paneTravelDurationMs(-2600)).toBe(CEILING_MS);
    expect(paneTravelDurationMs(Number.MAX_SAFE_INTEGER)).toBe(CEILING_MS);
  });

  it("never decreases as the distance grows", () => {
    const distances = Array.from({ length: 250 }, (_, index) => index * 12);
    const durations = distances.map(paneTravelDurationMs);
    for (const [index, duration] of durations.entries()) {
      expect(duration).toBeGreaterThanOrEqual(durations[Math.max(0, index - 1)]);
      expect(duration).toBeGreaterThanOrEqual(PANE_TRAVEL_MS);
      expect(duration).toBeLessThanOrEqual(CEILING_MS);
    }
  });
});

describe("distance aware pane travel progress", () => {
  it("defers to the timeline travel up to the reach of the timeline curve", () => {
    expect(TIMELINE_PANE_REACH_PX).toBe(360);
    expect(paneTravelProgress({ distancePx: 120, elapsedMs: 40, startAt: 0, travel: 0.42 })).toBe(
      0.42,
    );
    expect(
      paneTravelProgress({
        distancePx: TIMELINE_PANE_REACH_PX,
        elapsedMs: 40,
        startAt: 0,
        travel: 0.42,
      }),
    ).toBe(0.42);
  });

  it("runs its own clock on the gentler curve past that reach", () => {
    const options = { distancePx: 1233, elapsedMs: 0, startAt: 0, travel: 1 };
    const duration = 1233 / STRETCHED_PANE_SPEED_PX_PER_MS;
    expect(paneTravelProgress(options)).toBe(0);
    expect(paneTravelProgress({ ...options, elapsedMs: duration / 2 })).toBeCloseTo(0.802, 3);
    expect(paneTravelProgress({ ...options, elapsedMs: duration })).toBe(1);
  });

  it("leaves the timeline curve steeper than the stretched curve", () => {
    const sample = (ease: (value: number) => number) => {
      const steps = 20_000;
      return Array.from({ length: steps }, (_, index) => index + 1).reduce((peak, index) => {
        const previous = (index - 1) / steps;
        const current = index / steps;
        return Math.max(peak, (ease(current) - ease(previous)) / (current - previous));
      }, 0);
    };
    expect(sample(cameraEase)).toBeCloseTo(4.95, 2);
    expect(sample(cssEase)).toBeCloseTo(2.288, 2);
    expect(STRETCHED_PANE_SPEED_PX_PER_MS).toBeGreaterThan(MAX_PANE_SPEED_PX_PER_MS);
  });

  it("stays settled once the stretched duration has passed", () => {
    expect(
      paneTravelProgress({ distancePx: 1646, elapsedMs: 22_100, startAt: 17_100, travel: 1 }),
    ).toBe(1);
  });
});
