/// <reference types="jest" />

import { advanceScrollState, initialScrollState } from "./chatScrollState";
import {
  AT_END_PX,
  distanceFromEnd,
  isAtBottom,
  isAwayFromBottom,
  LOOKAHEAD_VIEWPORTS,
  nearEdges,
  nextPinned,
  REENGAGE_PX,
} from "./chatViewport";

const metrics = (distance: number, viewportHeight = 800) => ({
  offset: 1000,
  distance,
  viewportHeight,
});

describe("end math", () => {
  it("measures the distance left below the viewport", () => {
    expect(distanceFromEnd({ offset: 200, contentHeight: 1000, viewportHeight: 700 })).toBe(100);
  });

  it("treats the last four points as the end", () => {
    expect(isAtBottom(metrics(AT_END_PX))).toBe(true);
    expect(isAtBottom(metrics(AT_END_PX + 1))).toBe(false);
    expect(isAtBottom(null)).toBe(false);
  });

  it("offers the jump past half a viewport, never closer than 50pt", () => {
    expect(isAwayFromBottom(metrics(401))).toBe(true);
    expect(isAwayFromBottom(metrics(400))).toBe(false);
    expect(isAwayFromBottom(metrics(51, 60))).toBe(true);
    expect(isAwayFromBottom(metrics(50, 60))).toBe(false);
  });

  it("looks ahead a few viewports in both directions", () => {
    const lookahead = 800 * LOOKAHEAD_VIEWPORTS;

    expect(nearEdges({ offset: lookahead, distance: lookahead + 1, viewportHeight: 800 })).toEqual({
      start: true,
      end: false,
    });
    expect(nearEdges({ offset: lookahead + 1, distance: lookahead, viewportHeight: 800 })).toEqual({
      start: false,
      end: true,
    });
  });
});

describe("pinning", () => {
  it("lets go only when the reader drags up", () => {
    const base = { pinned: true, distance: 30, endProven: true };

    expect(nextPinned({ ...base, user: true, rising: true })).toBe(false);
    expect(nextPinned({ ...base, distance: 200, user: false, rising: true })).toBe(true);
    expect(nextPinned({ ...base, distance: 200, user: true, rising: false })).toBe(true);
  });

  it("re-engages near the end only once the live end is loaded", () => {
    const base = { pinned: false, user: true, rising: false };

    expect(nextPinned({ ...base, distance: REENGAGE_PX, endProven: true })).toBe(true);
    expect(nextPinned({ ...base, distance: REENGAGE_PX, endProven: false })).toBe(false);
    expect(nextPinned({ ...base, distance: REENGAGE_PX + 1, endProven: true })).toBe(false);
  });

  it("tracks reader scrolls through the scroll state", () => {
    const report = { contentHeight: 3000, viewportHeight: 800, version: 1, user: true };
    const atEnd = advanceScrollState({
      state: initialScrollState(true),
      report: { ...report, offset: 2200 },
      endProven: true,
    });
    const up = advanceScrollState({
      state: atEnd,
      report: { ...report, offset: 1500 },
      endProven: true,
    });

    expect(atEnd).toMatchObject({ pinned: true, userScrolled: true, version: 1 });
    expect(atEnd.metrics?.distance).toBe(0);
    expect(up.pinned).toBe(false);
    expect(up.metrics?.distance).toBe(700);
  });
});
