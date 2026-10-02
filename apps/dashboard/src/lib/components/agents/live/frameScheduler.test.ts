import { describe, expect, it, vi } from "vitest";
import { createFrameScheduler } from "./frameScheduler";

const createFrames = () => {
  const pending = new Map<number, () => void>();
  const handles = { last: 0 };

  return {
    pending,
    requestFrame: vi.fn((callback: () => void) => {
      handles.last += 1;
      pending.set(handles.last, callback);
      return handles.last;
    }),
    cancelFrame: vi.fn((handle: number) => {
      pending.delete(handle);
    }),
    runFrame: () => {
      const callbacks = [...pending.values()];

      pending.clear();
      for (const callback of callbacks) callback();
    },
  };
};

const createVisibility = () => {
  const listeners = new Set<() => void>();
  const unwatch = vi.fn();

  return {
    listeners,
    unwatch,
    watchVisibility: vi.fn((listener: () => void) => {
      listeners.add(listener);

      return () => {
        unwatch();
        listeners.delete(listener);
      };
    }),
    change: () => {
      for (const listener of [...listeners]) listener();
    },
  };
};

const createScheduler = () => {
  const frames = createFrames();
  const visibility = createVisibility();
  const run = vi.fn();
  const scheduler = createFrameScheduler({
    run,
    requestFrame: frames.requestFrame,
    cancelFrame: frames.cancelFrame,
    watchVisibility: visibility.watchVisibility,
  });

  return { frames, run, scheduler, visibility };
};

describe("createFrameScheduler", () => {
  it("coalesces any number of schedules into one run on the next frame", () => {
    const { frames, run, scheduler } = createScheduler();

    scheduler.schedule();
    scheduler.schedule();
    scheduler.schedule();
    expect(frames.requestFrame).toHaveBeenCalledTimes(1);
    expect(run).not.toHaveBeenCalled();

    frames.runFrame();
    expect(run).toHaveBeenCalledTimes(1);

    scheduler.schedule();
    expect(frames.requestFrame).toHaveBeenCalledTimes(2);

    frames.runFrame();
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("runs synchronously on flush and cancels the pending frame", () => {
    const { frames, run, scheduler } = createScheduler();

    scheduler.schedule();
    scheduler.flush();
    expect(run).toHaveBeenCalledTimes(1);
    expect(frames.cancelFrame).toHaveBeenCalledWith(1);
    expect(frames.pending.size).toBe(0);

    frames.runFrame();
    expect(run).toHaveBeenCalledTimes(1);

    scheduler.schedule();
    expect(frames.requestFrame).toHaveBeenCalledTimes(2);
  });

  it("runs on flush even when no frame is pending", () => {
    const { frames, run, scheduler } = createScheduler();

    scheduler.flush();

    expect(run).toHaveBeenCalledTimes(1);
    expect(frames.cancelFrame).not.toHaveBeenCalled();
  });

  it("cancels the pending frame on dispose and ignores later schedules and flushes", () => {
    const { frames, run, scheduler } = createScheduler();

    scheduler.schedule();
    scheduler.dispose();
    expect(frames.cancelFrame).toHaveBeenCalledWith(1);
    expect(frames.pending.size).toBe(0);

    scheduler.schedule();
    scheduler.flush();
    frames.runFrame();

    expect(frames.requestFrame).toHaveBeenCalledTimes(1);
    expect(run).not.toHaveBeenCalled();
  });

  it("lands a pending frame at once when the page visibility changes", () => {
    const { frames, run, scheduler, visibility } = createScheduler();

    scheduler.schedule();
    expect(visibility.watchVisibility).toHaveBeenCalledOnce();

    visibility.change();
    expect(run).toHaveBeenCalledOnce();
    expect(frames.cancelFrame).toHaveBeenCalledWith(1);
    expect(visibility.listeners.size).toBe(0);

    visibility.change();
    frames.runFrame();
    expect(run).toHaveBeenCalledOnce();
  });

  it("watches visibility only while a frame is pending", () => {
    const { frames, run, scheduler, visibility } = createScheduler();

    scheduler.flush();
    expect(visibility.watchVisibility).not.toHaveBeenCalled();

    scheduler.schedule();
    frames.runFrame();
    expect(visibility.unwatch).toHaveBeenCalledOnce();
    expect(visibility.listeners.size).toBe(0);

    scheduler.schedule();
    scheduler.dispose();
    expect(visibility.unwatch).toHaveBeenCalledTimes(2);
    expect(run).toHaveBeenCalledTimes(2);
  });
});
