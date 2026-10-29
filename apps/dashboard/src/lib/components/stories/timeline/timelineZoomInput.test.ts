import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SafariPinch,
  TimelineZoomFrame,
  WHEEL_ZOOM_MAX_RATIO,
  WHEEL_ZOOM_RATE,
  wheelZoomRatio,
  ZOOM_SETTLE_MS,
  ZoomGestureSettle,
} from "./timelineZoomInput";

interface Frames {
  readonly run: (at: number) => void;
  readonly pending: () => number;
}

interface GestureDetail {
  readonly scale: number;
  readonly clientX: number;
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

const gesture = (type: string, detail: GestureDetail) =>
  Object.assign(new Event(type, { cancelable: true }), detail);

describe("wheelZoomRatio", () => {
  it("scales the span in proportion to the pinch", () => {
    expect(wheelZoomRatio(0)).toBe(1);
    expect(wheelZoomRatio(10)).toBeCloseTo(Math.exp(10 * WHEEL_ZOOM_RATE));
    expect(wheelZoomRatio(4) * wheelZoomRatio(6)).toBeCloseTo(wheelZoomRatio(10));
  });

  it("narrows the span when the fingers spread and widens it when they close", () => {
    expect(wheelZoomRatio(-8)).toBeLessThan(1);
    expect(wheelZoomRatio(8)).toBeGreaterThan(1);
  });

  it("caps a mouse wheel notch at one gentle step", () => {
    expect(wheelZoomRatio(100)).toBe(WHEEL_ZOOM_MAX_RATIO);
    expect(wheelZoomRatio(-100)).toBe(1 / WHEEL_ZOOM_MAX_RATIO);
  });
});

describe("TimelineZoomFrame", () => {
  const frames: { current: Frames | undefined } = { current: undefined };

  beforeEach(() => {
    frames.current = fakeFrames();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("multiplies every pinch step of a frame into one zoom at the latest pointer", () => {
    const apply = vi.fn();
    const frame = new TimelineZoomFrame(apply);

    frame.push({ ratio: 0.9, clientX: 100 });
    frame.push({ ratio: 0.8, clientX: 110 });

    expect(apply).not.toHaveBeenCalled();
    expect(frames.current?.pending()).toBe(1);

    frames.current?.run(16);

    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply.mock.calls[0]?.[0].ratio).toBeCloseTo(0.72);
    expect(apply.mock.calls[0]?.[0].clientX).toBe(110);
  });

  it("starts a fresh product on the next frame", () => {
    const apply = vi.fn();
    const frame = new TimelineZoomFrame(apply);

    frame.push({ ratio: 0.5, clientX: 0 });
    frames.current?.run(16);
    frame.push({ ratio: 1.2, clientX: 0 });
    frames.current?.run(32);

    expect(apply.mock.calls.map(([zoom]) => zoom.ratio)).toEqual([0.5, 1.2]);
  });

  it("drops a pending zoom when a preset takes over", () => {
    const apply = vi.fn();
    const frame = new TimelineZoomFrame(apply);

    frame.push({ ratio: 0.9, clientX: 100 });
    frame.stop();
    frames.current?.run(16);

    expect(apply).not.toHaveBeenCalled();
    expect(frames.current?.pending()).toBe(0);
  });
});

describe("SafariPinch", () => {
  it("turns each change in gesture scale into a span ratio around the pointer", () => {
    const zoom = vi.fn();
    const pinch = new SafariPinch(zoom);
    const start = new Event("gesturestart", { cancelable: true });

    pinch.start(start);
    pinch.change(gesture("gesturechange", { scale: 1.25, clientX: 40 }));
    pinch.change(gesture("gesturechange", { scale: 1.5, clientX: 44 }));

    expect(start.defaultPrevented).toBe(true);
    expect(pinch.active).toBe(true);
    expect(zoom).toHaveBeenCalledTimes(2);
    expect(zoom.mock.calls[0]?.[0]).toEqual({ ratio: 0.8, clientX: 40 });
    expect(zoom.mock.calls[1]?.[0].ratio).toBeCloseTo(1.25 / 1.5);
    expect(zoom.mock.calls[1]?.[0].clientX).toBe(44);
  });

  it("ignores changes outside a gesture and stops at its end", () => {
    const zoom = vi.fn();
    const pinch = new SafariPinch(zoom);
    const stray = gesture("gesturechange", { scale: 2, clientX: 0 });

    pinch.change(stray);
    pinch.start(new Event("gesturestart", { cancelable: true }));
    pinch.end(new Event("gestureend", { cancelable: true }));
    pinch.change(gesture("gesturechange", { scale: 3, clientX: 0 }));

    expect(stray.defaultPrevented).toBe(true);
    expect(pinch.active).toBe(false);
    expect(zoom).not.toHaveBeenCalled();
  });

  it("ignores a change without a usable scale", () => {
    const zoom = vi.fn();
    const pinch = new SafariPinch(zoom);

    pinch.start(new Event("gesturestart", { cancelable: true }));
    pinch.change(new Event("gesturechange", { cancelable: true }));
    pinch.change(gesture("gesturechange", { scale: 0, clientX: 0 }));

    expect(zoom).not.toHaveBeenCalled();
  });
});

describe("ZoomGestureSettle", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("reports one zoom with the last span once the gesture goes quiet", () => {
    const settled = vi.fn();
    const settle = new ZoomGestureSettle(settled);

    settle.note(10);
    vi.advanceTimersByTime(ZOOM_SETTLE_MS - 1);
    settle.note(20);
    vi.advanceTimersByTime(ZOOM_SETTLE_MS - 1);
    settle.note(30);

    expect(settled).not.toHaveBeenCalled();

    vi.advanceTimersByTime(ZOOM_SETTLE_MS);

    expect(settled).toHaveBeenCalledExactlyOnceWith(30);
  });

  it("reports the pending gesture straight away when a preset or teardown flushes it", () => {
    const settled = vi.fn();
    const settle = new ZoomGestureSettle(settled);

    settle.note(42);
    settle.flush();
    vi.advanceTimersByTime(ZOOM_SETTLE_MS * 2);

    expect(settled).toHaveBeenCalledExactlyOnceWith(42);
  });

  it("reports nothing when no gesture is pending", () => {
    const settled = vi.fn();

    new ZoomGestureSettle(settled).flush();

    expect(settled).not.toHaveBeenCalled();
  });
});
