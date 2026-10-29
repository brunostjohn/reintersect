import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  TIMELINE_GLIDE_MS,
  TimelinePanner,
  WHEEL_GESTURE_GAP_MS,
  WHEEL_SWITCH_MIN_PX,
  WheelAxisLatch,
} from "./timelinePan";

interface Frames {
  readonly run: (at: number) => void;
  readonly pending: () => number;
}

const fakeFrames = (): Frames => {
  const queue = new Map<number, FrameRequestCallback>();
  const ids = { next: 1 };

  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    const id = ids.next;

    ids.next += 1;
    queue.set(id, callback);

    return id;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => queue.delete(id));

  return {
    run: (at) => {
      const callbacks = [...queue.values()];

      queue.clear();
      for (const callback of callbacks) callback(at);
    },
    pending: () => queue.size,
  };
};

describe("WheelAxisLatch", () => {
  it("keeps a gesture on the axis it started on through small cross-axis wobble", () => {
    const latch = new WheelAxisLatch();

    expect(latch.axisFor({ horizontal: 12, vertical: 2, at: 0 })).toBe("x");
    expect(latch.axisFor({ horizontal: 2, vertical: 3, at: 16 })).toBe("x");
    expect(latch.axisFor({ horizontal: 0, vertical: WHEEL_SWITCH_MIN_PX - 1, at: 32 })).toBe("x");
  });

  it("hands a sideways flick's momentum over to a vertical scroll that takes over", () => {
    const latch = new WheelAxisLatch();

    expect(latch.axisFor({ horizontal: 30, vertical: 1, at: 0 })).toBe("x");
    expect(latch.axisFor({ horizontal: 2, vertical: 1, at: 16 })).toBe("x");
    expect(latch.axisFor({ horizontal: 1, vertical: 14, at: 32 })).toBe("y");
    expect(latch.axisFor({ horizontal: 2, vertical: 3, at: 48 })).toBe("y");
  });

  it("decides again after the wheel goes quiet", () => {
    const latch = new WheelAxisLatch();

    expect(latch.axisFor({ horizontal: 12, vertical: 2, at: 0 })).toBe("x");
    expect(latch.axisFor({ horizontal: 1, vertical: 3, at: WHEEL_GESTURE_GAP_MS + 1 })).toBe("y");
  });

  it("treats a straight vertical swipe as native scrolling", () => {
    const latch = new WheelAxisLatch();

    expect(latch.axisFor({ horizontal: 0, vertical: 20, at: 0 })).toBe("y");
    expect(latch.axisFor({ horizontal: 5, vertical: 5, at: 200 })).toBe("y");
  });
});

describe("TimelinePanner", () => {
  const frames: { current: Frames | undefined } = { current: undefined };

  beforeEach(() => {
    frames.current = fakeFrames();
    vi.spyOn(performance, "now").mockReturnValue(0);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("applies every wheel delta of a frame in one write", () => {
    const apply = vi.fn();
    const panner = new TimelinePanner(apply);

    panner.nudge(10);
    panner.nudge(15);
    panner.nudge(-5);

    expect(apply).not.toHaveBeenCalled();
    expect(frames.current?.pending()).toBe(1);

    frames.current?.run(16);

    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply).toHaveBeenCalledWith(20);
  });

  it("glides a step over a few frames and lands on the whole distance", () => {
    const applied: Array<number> = [];
    const panner = new TimelinePanner((delta) => applied.push(delta));

    panner.glide(100);
    frames.current?.run(TIMELINE_GLIDE_MS / 3);
    frames.current?.run((TIMELINE_GLIDE_MS * 2) / 3);
    frames.current?.run(TIMELINE_GLIDE_MS);

    expect(applied.length).toBe(3);
    expect(applied[0]).toBeGreaterThan(applied[2] ?? 0);
    expect(applied.reduce((total, delta) => total + delta, 0)).toBeCloseTo(100);
    expect(frames.current?.pending()).toBe(0);
  });

  it("drops what's pending when a drag or a zoom takes over", () => {
    const apply = vi.fn();
    const panner = new TimelinePanner(apply);

    panner.nudge(10);
    panner.glide(50);
    panner.stop();
    frames.current?.run(16);

    expect(apply).not.toHaveBeenCalled();
    expect(frames.current?.pending()).toBe(0);
  });
});
