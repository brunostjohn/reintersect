import { describe, expect, it } from "vitest";
import { barGeometry, phaseSegments } from "./timelineLayout";
import {
  edgeFadeMask,
  TIMELINE_EDGE_FADE_PX,
  trackBackground,
  trackStops,
  warmthBackground,
  warmthStops,
} from "./timelinePaint";
import { createTimelineScale, TIMELINE_DAY_MS } from "./timelineScale";

const DAY = TIMELINE_DAY_MS;

const START = new Date(2026, 8, 1).getTime();

const scale = createTimelineScale({ domain: { start: START, end: START + 50 * DAY }, width: 500 });

const offsets = (stops: ReadonlyArray<{ readonly offset: number }>) =>
  stops.map((stop) => stop.offset);

describe("trackStops", () => {
  it("brightens the phase the story is in now and blends into it without a gap", () => {
    const segments = phaseSegments({
      startedAt: START,
      endAt: START + 40 * DAY,
      phase: "doing",
      changes: [{ id: "c1", phase: "doing", fromPhase: "discussing", at: START + 20 * DAY }],
    });
    const bar = barGeometry({ segments, scale });
    const stops = trackStops({ segments, bar, scale });
    const [first, second, third, fourth] = stops;

    expect(stops).toHaveLength(4);
    expect(first?.offset).toBe(0);
    expect(fourth?.offset).toBe(1);
    expect(first?.alpha).toBe(second?.alpha);
    expect(third?.alpha).toBeGreaterThan(second?.alpha ?? 1);
    expect((third?.offset ?? 0) - (second?.offset ?? 0)).toBeCloseTo(8 / 400);
  });

  it("fades a quiet story's bar out toward today", () => {
    const segments = phaseSegments({
      startedAt: START,
      endAt: START + 40 * DAY,
      phase: "quiet",
      changes: [{ id: "c1", phase: "quiet", fromPhase: "doing", at: START + 30 * DAY }],
    });
    const bar = barGeometry({ segments, scale });
    const stops = trackStops({ segments, bar, scale });

    expect(stops.at(-1)).toEqual({ offset: 1, alpha: 0 });
    expect(stops.at(-2)?.alpha).toBeGreaterThan(0);
  });

  it("keeps a done story's bar one quiet tone to its end", () => {
    const segments = phaseSegments({
      startedAt: START,
      endAt: START + 30 * DAY,
      phase: "done",
      changes: [{ id: "c1", phase: "done", fromPhase: "doing", at: START + 30 * DAY }],
    });
    const bar = barGeometry({ segments, scale });
    const alphas = new Set(trackStops({ segments, bar, scale }).map((stop) => stop.alpha));

    expect(alphas.size).toBe(1);
  });

  it("never steps an offset backwards when a phase is shorter than the blend", () => {
    const segments = phaseSegments({
      startedAt: START,
      endAt: START + 40 * DAY,
      phase: "doing",
      changes: [
        { id: "c1", phase: "waiting", fromPhase: "discussing", at: START + 20 * DAY },
        { id: "c2", phase: "doing", fromPhase: "waiting", at: START + 20.2 * DAY },
      ],
    });
    const bar = barGeometry({ segments, scale });
    const stops = offsets(trackStops({ segments, bar, scale }));

    expect(stops).toEqual([...stops].sort((a, b) => a - b));
  });
});

describe("warmthStops", () => {
  const bar = { x: 0, width: 400 };

  it("warms toward each decision, peaks on it and lets go right after", () => {
    const stops = warmthStops({ decisionsX: [300], bar });
    const peak = stops.reduce((best, stop) => (stop.alpha > best.alpha ? stop : best));

    expect(peak.offset).toBeCloseTo(300 / 400);
    expect(stops[0]).toEqual({ offset: (300 - 160) / 400, alpha: 0 });
    expect(stops.at(-1)?.alpha).toBe(0);
    expect(stops.at(-1)?.offset).toBeCloseTo(310 / 400);
    expect(offsets(stops)).toEqual([...offsets(stops)].sort((a, b) => a - b));
  });

  it("starts the next ramp after the last decision instead of overlapping it", () => {
    const stops = warmthStops({ decisionsX: [120, 60], bar });
    const zeros = stops.filter((stop) => stop.alpha === 0).map((stop) => stop.offset);

    expect(zeros[0]).toBe(0);
    expect(zeros[2]).toBeCloseTo(70 / 400);
    expect(offsets(stops)).toEqual([...offsets(stops)].sort((a, b) => a - b));
  });

  it("ignores decisions outside the bar", () => {
    expect(warmthStops({ decisionsX: [-20, 480], bar })).toEqual([]);
  });
});

describe("backgrounds", () => {
  it("paints the track in the muted tone and the warmth in the element's own colour", () => {
    expect(
      trackBackground([
        { offset: 0, alpha: 0.2 },
        { offset: 1, alpha: 0 },
      ]),
    ).toBe(
      "linear-gradient(to right, hsl(var(--muted-foreground) / 0.2) 0%, hsl(var(--muted-foreground) / 0) 100%)",
    );
    expect(
      warmthBackground([
        { offset: 0.25, alpha: 0 },
        { offset: 0.5, alpha: 0.5 },
      ]),
    ).toBe(
      "linear-gradient(to right, color-mix(in srgb, currentColor 0%, transparent) 25%, color-mix(in srgb, currentColor 50%, transparent) 50%)",
    );
  });

  it("draws nothing without at least two stops", () => {
    expect(warmthBackground([])).toBeUndefined();
    expect(trackBackground([{ offset: 0, alpha: 0.2 }])).toBeUndefined();
  });
});

describe("edgeFadeMask", () => {
  const fade = `${TIMELINE_EDGE_FADE_PX}px`;

  it("leaves the lane unmasked when nothing is cut", () => {
    expect(edgeFadeMask({ left: false, right: false })).toBeUndefined();
  });

  it("fades only the side where content runs past the edge", () => {
    expect(edgeFadeMask({ left: true, right: false })).toBe(
      `linear-gradient(to right, transparent, black ${fade}, black)`,
    );
    expect(edgeFadeMask({ left: false, right: true })).toBe(
      `linear-gradient(to right, black, black calc(100% - ${fade}), transparent)`,
    );
  });

  it("fades both sides when content runs past both edges", () => {
    expect(edgeFadeMask({ left: true, right: true })).toBe(
      `linear-gradient(to right, transparent, black ${fade}, black calc(100% - ${fade}), transparent)`,
    );
  });
});
