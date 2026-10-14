import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PRELOAD_DEBUG_GLOBAL,
  PRELOAD_DEBUG_STORAGE_KEY,
  PreloadDebugCounter,
  preloadDebugCounter,
} from "./preloadDebug";

afterEach(() => {
  localStorage.removeItem(PRELOAD_DEBUG_STORAGE_KEY);
  vi.restoreAllMocks();
});

describe("PreloadDebugCounter", () => {
  it("counts a preload in flight until its first page completes", () => {
    const counter = new PreloadDebugCounter();
    const first = counter.track("circleChat.card");
    const second = counter.track("posts.thisPost");

    expect(counter.snapshot).toEqual({
      active: 2,
      inFlight: 2,
      peakInFlight: 2,
      started: 2,
      completed: 0,
      cancelled: 0,
    });

    first.complete();
    first.cleanup();
    second.cleanup();

    expect(counter.snapshot).toEqual({
      active: 0,
      inFlight: 0,
      peakInFlight: 2,
      started: 2,
      completed: 1,
      cancelled: 1,
    });
  });

  it("ignores repeated settlement and completion after release", () => {
    const counter = new PreloadDebugCounter();
    const handle = counter.track("circles.thisCircle");

    handle.cleanup();
    handle.cleanup();
    handle.complete();

    expect(counter.snapshot).toMatchObject({ active: 0, inFlight: 0, completed: 0, cancelled: 1 });
  });

  it("resets totals and the peak down to what is still in flight", () => {
    const counter = new PreloadDebugCounter();
    const kept = counter.track("home.brief");
    counter.track("home.riverItems").complete();

    counter.reset();

    expect(counter.snapshot).toEqual({
      active: 2,
      inFlight: 1,
      peakInFlight: 1,
      started: 0,
      completed: 0,
      cancelled: 0,
    });
    kept.cleanup();
  });

  it("logs only while the storage flag is on", () => {
    const debug = vi.spyOn(console, "debug").mockImplementation(() => undefined);
    const counter = new PreloadDebugCounter();

    counter.track("activity.needsYouCount");
    expect(debug).not.toHaveBeenCalled();

    localStorage.setItem(PRELOAD_DEBUG_STORAGE_KEY, "1");
    counter.track("activity.needsYouCount").complete();

    expect(debug.mock.calls.map(([message]) => message)).toEqual([
      "[preload] start activity.needsYouCount",
      "[preload] complete activity.needsYouCount",
    ]);
  });

  it("publishes one shared counter on the global for the browser console", () => {
    const counter = preloadDebugCounter();
    const view = Reflect.get(globalThis, PRELOAD_DEBUG_GLOBAL);
    const handle = counter.track("people.person");

    expect(preloadDebugCounter()).toBe(counter);
    expect(view.counts).toEqual(counter.snapshot);
    handle.cleanup();
  });
});
