import type { MomentPoint } from "./timelineLayout";
import { describe, expect, it } from "vitest";
import {
  barGeometry,
  clusterMoments,
  edgeCuts,
  momentLabelRooms,
  phaseSegments,
  placeCard,
  spanGeometry,
  storyBarEnd,
  TIMELINE_BAR_HEIGHT,
  TIMELINE_CARD_WIDTH,
  TIMELINE_MOMENT_GAP_PX,
} from "./timelineLayout";
import { createTimelineScale, TIMELINE_DAY_MS } from "./timelineScale";

const DAY = TIMELINE_DAY_MS;

const START = new Date(2026, 8, 1).getTime();

const NOW = START + 40 * DAY;

const scale = createTimelineScale({ domain: { start: START, end: START + 50 * DAY }, width: 500 });

const atPx = (px: number) => START + px * (DAY / 10);

describe("storyBarEnd", () => {
  it("runs a live story's bar to now", () => {
    const end = storyBarEnd({
      phase: "doing",
      lastActivityAt: START + DAY,
      phaseChangedAt: START + 2 * DAY,
      now: NOW,
    });

    expect(end).toBe(NOW);
  });

  it("ends a done story's bar at its last activity or phase change", () => {
    const done = storyBarEnd({
      phase: "done",
      lastActivityAt: START + 30 * DAY,
      phaseChangedAt: START + 28 * DAY,
      now: NOW,
    });

    expect(done).toBe(START + 30 * DAY);
  });

  it("runs a quiet story's bar on to now so it can fade out toward today", () => {
    const quiet = storyBarEnd({
      phase: "quiet",
      lastActivityAt: START + 10 * DAY,
      phaseChangedAt: START + 20 * DAY,
      now: NOW,
    });

    expect(quiet).toBe(NOW);
  });
});

describe("phaseSegments", () => {
  it("draws one current segment when the story never changed phase", () => {
    expect(
      phaseSegments({ startedAt: START, endAt: NOW, phase: "discussing", changes: [] }),
    ).toEqual([{ phase: "discussing", start: START, end: NOW, current: true }]);
  });

  it("orders newest-first changes into contiguous segments that end in the current phase", () => {
    const segments = phaseSegments({
      startedAt: START,
      endAt: NOW,
      phase: "doing",
      changes: [
        { id: "c3", phase: "doing", fromPhase: "waiting", at: START + 20 * DAY },
        { id: "c2", phase: "waiting", fromPhase: "discussing", at: START + 10 * DAY },
      ],
    });

    expect(segments).toEqual([
      { phase: "discussing", start: START, end: START + 10 * DAY, current: false },
      { phase: "waiting", start: START + 10 * DAY, end: START + 20 * DAY, current: false },
      { phase: "doing", start: START + 20 * DAY, end: NOW, current: true },
    ]);
  });

  it("opens on discussing when the earliest change doesn't say where it came from", () => {
    const [opening] = phaseSegments({
      startedAt: START,
      endAt: NOW,
      phase: "waiting",
      changes: [{ id: "c1", phase: "waiting", fromPhase: null, at: START + 5 * DAY }],
    });

    expect(opening).toEqual({
      phase: "discussing",
      start: START,
      end: START + 5 * DAY,
      current: false,
    });
  });

  it("clamps changes before the start, ignores changes after the end and merges repeats", () => {
    const segments = phaseSegments({
      startedAt: START,
      endAt: START + 30 * DAY,
      phase: "doing",
      changes: [
        { id: "c1", phase: "doing", fromPhase: "discussing", at: START - DAY },
        { id: "c2", phase: "doing", fromPhase: "doing", at: START + 10 * DAY },
        { id: "c3", phase: "done", fromPhase: "doing", at: START + 40 * DAY },
      ],
    });

    expect(segments).toEqual([
      { phase: "doing", start: START, end: START + 30 * DAY, current: true },
    ]);
  });

  it("keeps a story that just started as a single zero-length segment", () => {
    expect(
      phaseSegments({ startedAt: NOW, endAt: NOW - DAY, phase: "discussing", changes: [] }),
    ).toEqual([{ phase: "discussing", start: NOW, end: NOW, current: true }]);
  });

  it("doesn't mark an earlier phase current when the done segment has no length", () => {
    const segments = phaseSegments({
      startedAt: START,
      endAt: START + 20 * DAY,
      phase: "done",
      changes: [{ id: "c1", phase: "done", fromPhase: "doing", at: START + 20 * DAY }],
    });

    expect(segments).toEqual([
      { phase: "doing", start: START, end: START + 20 * DAY, current: false },
    ]);
  });
});

describe("barGeometry", () => {
  it("draws one track from the story's start to its end, across every phase", () => {
    const segments = phaseSegments({
      startedAt: START + 5 * DAY,
      endAt: START + 40 * DAY,
      phase: "doing",
      changes: [{ id: "c1", phase: "doing", fromPhase: "discussing", at: START + 20 * DAY }],
    });
    const bar = barGeometry({ segments, scale });

    expect(bar.x).toBeCloseTo(50);
    expect(bar.width).toBeCloseTo(350);
  });

  it("grows a bar with no length back from its end to a round minimum", () => {
    const segments = phaseSegments({
      startedAt: START + 10 * DAY,
      endAt: START + 10 * DAY,
      phase: "discussing",
      changes: [],
    });
    const bar = barGeometry({ segments, scale });

    expect(bar.width).toBeCloseTo(TIMELINE_BAR_HEIGHT);
    expect(bar.x + bar.width).toBeCloseTo(100);
  });

  it("trims a track that runs far outside the drawn window so its ends stay offscreen", () => {
    const segments = phaseSegments({
      startedAt: START - 400 * DAY,
      endAt: START + 900 * DAY,
      phase: "doing",
      changes: [],
    });
    const bar = barGeometry({ segments, scale });

    expect(bar.x).toBeLessThan(0);
    expect(bar.x).toBeGreaterThan(-100);
    expect(bar.x + bar.width).toBeGreaterThan(500);
    expect(bar.x + bar.width).toBeLessThan(600);
  });
});

describe("spanGeometry", () => {
  it("projects a date range through the scale the way a story's bar is drawn", () => {
    const span = spanGeometry({ start: START + 5 * DAY, end: START + 40 * DAY, scale });

    expect(span.x).toBeCloseTo(50);
    expect(span.width).toBeCloseTo(350);
  });

  it("stretches with the scale, so a closer zoom draws the same range wider", () => {
    const closer = createTimelineScale({
      domain: { start: START, end: START + 25 * DAY },
      width: 500,
    });
    const wide = spanGeometry({ start: START + 5 * DAY, end: START + 15 * DAY, scale });
    const close = spanGeometry({ start: START + 5 * DAY, end: START + 15 * DAY, scale: closer });

    expect(close.width).toBeCloseTo(wide.width * 2);
    expect(close.x).toBeCloseTo(wide.x * 2);
  });
});

describe("clusterMoments", () => {
  it("groups moments closer than the gap and shows the gavel when a decision is inside", () => {
    const clusters = clusterMoments({
      moments: [
        { id: "call", kind: "call", at: atPx(100) },
        { id: "decision", kind: "decision", at: atPx(110) },
        { id: "agreed", kind: "agreed", at: atPx(115) },
        { id: "later", kind: "agreed", at: atPx(300) },
      ],
      scale,
      minGapPx: 22,
    });

    expect(clusters.map(({ key, kind, at, count }) => ({ key, kind, at, count }))).toEqual([
      { key: "decision", kind: "decision", at: atPx(110), count: 3 },
      { key: "later", kind: "agreed", at: atPx(300), count: 1 },
    ]);
    expect(clusters[0].x).toBeCloseTo(110);
    expect(clusters[1].x).toBeCloseTo(300);
  });

  it("measures the gap from the first moment so a chain doesn't swallow the lane", () => {
    const clusters = clusterMoments({
      moments: [
        { id: "a", kind: "call", at: atPx(100) },
        { id: "b", kind: "call", at: atPx(115) },
        { id: "c", kind: "call", at: atPx(130) },
      ],
      scale,
      minGapPx: 22,
    });

    expect(clusters.map((cluster) => cluster.count)).toEqual([2, 1]);
  });

  it("leaves out moments outside the lane", () => {
    const clusters = clusterMoments({
      moments: [
        { id: "before", kind: "decision", at: START - DAY },
        { id: "after", kind: "decision", at: START + 60 * DAY },
        { id: "inside", kind: "call", at: atPx(250) },
      ],
      scale,
      minGapPx: 22,
    });

    expect(clusters.map((cluster) => cluster.key)).toEqual(["inside"]);
  });

  it("merges moments as a pinch widens the view and splits them as it narrows", () => {
    const moments: ReadonlyArray<MomentPoint> = [
      { id: "call", kind: "call", at: START + 10 * DAY },
      { id: "decision", kind: "decision", at: START + 11 * DAY },
    ];
    const countsAt = (spanDays: number) =>
      clusterMoments({
        moments,
        scale: createTimelineScale({
          domain: { start: START, end: START + spanDays * DAY },
          width: 500,
        }),
        minGapPx: TIMELINE_MOMENT_GAP_PX,
      }).map((cluster) => cluster.count);

    expect(countsAt(14)).toEqual([1, 1]);
    expect(countsAt(55)).toEqual([2]);
  });
});

describe("edgeCuts", () => {
  const laneWidth = 500;
  const inside = { x: 600, width: 200 };

  it("cuts the side a bar runs past and nothing else", () => {
    expect(edgeCuts({ bar: { x: 400, width: 300 }, momentsX: [], laneWidth })).toEqual({
      left: true,
      right: false,
    });
    expect(edgeCuts({ bar: { x: 900, width: 300 }, momentsX: [], laneWidth })).toEqual({
      left: false,
      right: true,
    });
    expect(edgeCuts({ bar: { x: -32, width: 1100 }, momentsX: [], laneWidth })).toEqual({
      left: true,
      right: true,
    });
  });

  it("cuts nothing when the bar and its moments sit inside the lane", () => {
    expect(edgeCuts({ bar: inside, momentsX: [650, 700], laneWidth })).toEqual({
      left: false,
      right: false,
    });
    expect(edgeCuts({ bar: { x: 450, width: 0 }, momentsX: [], laneWidth })).toEqual({
      left: false,
      right: false,
    });
  });

  it("cuts the right side when a moment label could run past it", () => {
    expect(edgeCuts({ bar: { x: 600, width: 350 }, momentsX: [950], laneWidth }).right).toBe(true);
  });

  it("cuts the left side when a moment straddles it or its label runs into view", () => {
    expect(edgeCuts({ bar: inside, momentsX: [505], laneWidth }).left).toBe(true);
    expect(edgeCuts({ bar: inside, momentsX: [430], laneWidth }).left).toBe(true);
    expect(edgeCuts({ bar: inside, momentsX: [360], laneWidth }).left).toBe(false);
  });
});

describe("momentLabelRooms", () => {
  it("gives each label the room up to the next moment, capped for the last one", () => {
    const rooms = momentLabelRooms([{ x: 100 }, { x: 140 }, { x: 400 }]);

    expect(rooms[0]).toBe(32);
    expect(rooms[1]).toBeLessThan(260);
    expect(rooms[2]).toBe(rooms[1]);
  });

  it("leaves no room when moments sit closer than a label can fit", () => {
    const [first] = momentLabelRooms([{ x: 100 }, { x: 105 }]);

    expect(first).toBeLessThan(0);
  });
});

describe("placeCard", () => {
  it("opens below the row when there's room and above it near the bottom", () => {
    expect(
      placeCard({ anchor: { x: 300, top: 100, bottom: 140 }, width: 900, height: 600 }),
    ).toEqual({ left: 276, top: 146, above: false });
    expect(
      placeCard({ anchor: { x: 300, top: 520, bottom: 560 }, width: 900, height: 600 }),
    ).toEqual({ left: 276, top: 514, above: true });
  });

  it("keeps the card inside the timeline's edges", () => {
    const right = placeCard({ anchor: { x: 890, top: 100, bottom: 140 }, width: 900, height: 600 });
    const left = placeCard({ anchor: { x: 4, top: 100, bottom: 140 }, width: 900, height: 600 });

    expect(right.left).toBe(900 - TIMELINE_CARD_WIDTH - 8);
    expect(left.left).toBe(8);
  });
});
