import type { CatchUpActivity } from "./catchUpActivity";
import { describe, expect, it } from "vitest";
import {
  activityDone,
  CATCH_UP_ACTIVE_MS,
  CATCH_UP_IDLE,
  CATCH_UP_MOVE_GAP_MS,
  recordMove,
} from "./catchUpActivity";

const moveEvery = (stepMs: number, untilMs: number, from: CatchUpActivity = CATCH_UP_IDLE) => {
  const times = Array.from(
    { length: Math.floor(untilMs / stepMs) + 1 },
    (_, index) => index * stepMs,
  );

  return times.reduce(recordMove, from);
};

describe("recordMove", () => {
  it("starts counting from the second move", () => {
    expect(recordMove(CATCH_UP_IDLE, 5000)).toEqual({ activeMs: 0, lastMoveMs: 5000 });
  });

  it("counts steady movement toward the dwell", () => {
    expect(moveEvery(100, 1000).activeMs).toBe(1000);
  });

  it("leaves out pauses longer than the gap", () => {
    const moving = moveEvery(100, 1000);
    const resumed = recordMove(moving, 1000 + CATCH_UP_MOVE_GAP_MS + 1);

    expect(resumed.activeMs).toBe(moving.activeMs);
  });

  it("ignores a clock that went backwards", () => {
    const moving = recordMove(CATCH_UP_IDLE, 2000);

    expect(recordMove(moving, 1500).activeMs).toBe(0);
  });
});

describe("activityDone", () => {
  it("dismisses after twenty seconds of movement", () => {
    expect(activityDone(moveEvery(100, CATCH_UP_ACTIVE_MS - 100))).toBe(false);
    expect(activityDone(moveEvery(100, CATCH_UP_ACTIVE_MS))).toBe(true);
  });

  it("never dismisses on a still pointer", () => {
    expect(activityDone(moveEvery(CATCH_UP_MOVE_GAP_MS + 1, CATCH_UP_ACTIVE_MS * 3))).toBe(false);
  });
});
