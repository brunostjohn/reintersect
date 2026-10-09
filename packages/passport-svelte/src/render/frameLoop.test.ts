import { describe, expect, it, vi } from "vitest";
import { createFrameLoop } from "./frameLoop";

interface SchedulerSlot {
  next: number;
  hidden: boolean;
}

const fakeScheduler = () => {
  const queue = new Map<number, (nowMs: number) => void>();
  const listeners = new Set<() => void>();
  const slot: SchedulerSlot = { next: 1, hidden: false };

  return {
    requestFrame: (callback: (nowMs: number) => void) => {
      const handle = slot.next;

      slot.next += 1;
      queue.set(handle, callback);

      return handle;
    },
    cancelFrame: (handle: number) => {
      queue.delete(handle);
    },
    visibility: {
      hidden: () => slot.hidden,
      watch: (listener: () => void) => {
        listeners.add(listener);

        return () => listeners.delete(listener);
      },
    },
    pending: () => queue.size,
    listeners: () => listeners.size,
    flush: (nowMs: number) => {
      const callbacks = [...queue.values()];

      queue.clear();

      for (const callback of callbacks) callback(nowMs);
    },
    setHidden: (hidden: boolean) => {
      slot.hidden = hidden;

      for (const listener of listeners) listener();
    },
  };
};

const loopWith = (isAnimating: () => boolean) => {
  const scheduler = fakeScheduler();
  const frame = vi.fn<(nowMs: number, dtMs: number) => void>();
  const loop = createFrameLoop({
    frame,
    isAnimating,
    requestFrame: scheduler.requestFrame,
    cancelFrame: scheduler.cancelFrame,
    visibility: scheduler.visibility,
  });

  return { scheduler, frame, loop };
};

const deltas = (frame: ReturnType<typeof loopWith>["frame"]) =>
  frame.mock.calls.map(([, dtMs]) => dtMs);

describe("createFrameLoop", () => {
  it("draws once per request and idles when nothing animates", () => {
    const { scheduler, frame, loop } = loopWith(() => false);

    loop.request();
    loop.request();

    expect(scheduler.pending()).toBe(1);

    scheduler.flush(16);

    expect(frame).toHaveBeenCalledExactlyOnceWith(16, 16.7);
    expect(scheduler.pending()).toBe(0);
  });

  it("keeps drawing while something animates and stops when it settles", () => {
    const animating = { value: true };
    const { scheduler, frame, loop } = loopWith(() => animating.value);

    loop.request();
    scheduler.flush(16);
    scheduler.flush(32);
    scheduler.flush(48);

    expect(frame).toHaveBeenCalledTimes(3);
    expect(scheduler.pending()).toBe(1);

    animating.value = false;
    scheduler.flush(64);

    expect(frame).toHaveBeenCalledTimes(4);
    expect(scheduler.pending()).toBe(0);
  });

  it("pauses while the document is hidden and resumes when it is visible", () => {
    const { scheduler, frame, loop } = loopWith(() => true);

    loop.request();
    scheduler.setHidden(true);

    expect(scheduler.pending()).toBe(0);

    loop.request();

    expect(scheduler.pending()).toBe(0);

    scheduler.setHidden(false);

    expect(scheduler.pending()).toBe(1);

    scheduler.flush(100);

    expect(frame).toHaveBeenCalledExactlyOnceWith(100, 16.7);
  });

  it("stops scheduling and listening once destroyed", () => {
    const { scheduler, frame, loop } = loopWith(() => true);

    loop.request();
    loop.destroy();
    loop.request();

    expect(scheduler.pending()).toBe(0);
    expect(scheduler.listeners()).toBe(0);
    expect(frame).not.toHaveBeenCalled();
  });
});

describe("frame deltas", () => {
  it("uses rAF timestamps only, clamped to 1-50ms, and never goes negative", () => {
    const { scheduler, frame, loop } = loopWith(() => true);

    loop.request();

    for (const nowMs of [1000, 1016, 1020, 1020, 1015, 1400, 1416]) scheduler.flush(nowMs);

    expect(deltas(frame)).toEqual([16.7, 16, 4, 1, 1, 50, 16]);
  });

  it("starts at 16.7ms again on the first frame after idling", () => {
    const animating = { value: true };
    const { scheduler, frame, loop } = loopWith(() => animating.value);

    loop.request();
    scheduler.flush(1000);
    animating.value = false;
    scheduler.flush(1016);
    loop.request();
    scheduler.flush(9000);

    expect(deltas(frame)).toEqual([16.7, 16, 16.7]);
  });

  it("keeps the clock running when a frame requests the next one itself", () => {
    const scheduler = fakeScheduler();
    const slot: { loop: ReturnType<typeof createFrameLoop> | null } = { loop: null };
    const frame = vi.fn<(nowMs: number, dtMs: number) => void>(() => slot.loop?.request());

    slot.loop = createFrameLoop({
      frame,
      isAnimating: () => false,
      requestFrame: scheduler.requestFrame,
      cancelFrame: scheduler.cancelFrame,
      visibility: scheduler.visibility,
    });
    slot.loop.request();
    scheduler.flush(1000);
    scheduler.flush(1020);

    expect(deltas(frame)).toEqual([16.7, 20]);
  });

  it("starts at 16.7ms again after the tab was hidden", () => {
    const { scheduler, frame, loop } = loopWith(() => true);

    loop.request();
    scheduler.flush(1000);
    scheduler.flush(1016);
    scheduler.setHidden(true);
    scheduler.setHidden(false);
    scheduler.flush(60_000);
    scheduler.flush(60_020);

    expect(deltas(frame)).toEqual([16.7, 16, 16.7, 20]);
  });
});
