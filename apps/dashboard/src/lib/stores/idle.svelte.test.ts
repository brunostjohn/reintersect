import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import IdleProvider from "./IdleProvider.test.svelte";
import { IdleStore } from "./idle.svelte";

const cleanups = new Set<() => void>();

const makeStore = () => {
  const holder: { store?: IdleStore } = {};
  const cleanup = $effect.root(() => {
    holder.store = new IdleStore();
  });
  cleanups.add(cleanup);
  flushSync();
  if (!holder.store) throw new Error("Expected idle store");

  return { store: holder.store, cleanup };
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(document, "hidden", "get").mockReturnValue(false);
});

afterEach(() => {
  for (const cleanup of cleanups) cleanup();
  cleanups.clear();
  document.body.replaceChildren();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("shared input idleness", () => {
  it("releases listeners when the provider unmounts before its first effect flush", async () => {
    const provider = mount(IdleProvider, { target: document.createElement("div") });

    await unmount(provider);
    flushSync();
    vi.advanceTimersByTime(1000);
    expect(provider.isIdle()).toBe(true);

    window.dispatchEvent(new Event("keydown"));
    expect(provider.isIdle()).toBe(true);
  });

  it.each(["wheel", "keydown", "pointerdown", "pointermove", "touchstart", "touchmove", "click"])(
    "stays active while %s input continues inside a nested scroller",
    (event) => {
      const { store } = makeStore();
      const idle = store.track(1000);
      flushSync();
      const scroller = document.createElement("div");
      document.body.append(scroller);

      vi.advanceTimersByTime(900);
      scroller.dispatchEvent(new Event(event, { bubbles: true }));
      vi.advanceTimersByTime(900);
      expect(idle.current).toBe(false);

      vi.advanceTimersByTime(100);
      expect(idle.current).toBe(true);
    },
  );

  it("does not treat programmatic scrolling as user input", () => {
    const { store } = makeStore();
    const idle = store.track(1000);
    flushSync();
    vi.advanceTimersByTime(1000);

    const scroller = document.createElement("div");
    document.body.append(scroller);
    scroller.dispatchEvent(new Event("scroll"));
    window.dispatchEvent(new Event("scroll"));

    expect(idle.current).toBe(true);
  });

  it("resets idleness when focus returns without pointer or keyboard input", () => {
    const { store } = makeStore();
    const idle = store.track(1000);
    flushSync();
    vi.advanceTimersByTime(1000);
    expect(idle.current).toBe(true);

    window.dispatchEvent(new Event("focus"));
    expect(idle.current).toBe(false);
  });

  it("resets on becoming visible but not on becoming hidden", () => {
    const { store } = makeStore();
    const idle = store.track(1000);
    flushSync();
    vi.advanceTimersByTime(1000);

    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(idle.current).toBe(true);

    vi.spyOn(document, "hidden", "get").mockReturnValue(false);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(idle.current).toBe(false);
  });

  it("shares thresholds across consumers and retains listeners after a consumer unmounts", () => {
    const { store } = makeStore();
    const consumerCleanup = $effect.root(() => {
      store.track(1000);
    });
    flushSync();
    const idle = store.track(1000);
    expect(store.track(1000)).toBe(idle);
    consumerCleanup();
    vi.advanceTimersByTime(1000);
    expect(idle.current).toBe(true);

    window.dispatchEvent(new Event("keydown"));
    expect(idle.current).toBe(false);
  });

  it("keeps each threshold independent and removes listeners with the provider", () => {
    const { store, cleanup } = makeStore();
    const shortIdle = store.track(1000);
    const longIdle = store.track(5000);
    flushSync();
    vi.advanceTimersByTime(1000);
    expect(shortIdle.current).toBe(true);
    expect(longIdle.current).toBe(false);

    cleanup();
    cleanups.delete(cleanup);
    window.dispatchEvent(new Event("keydown"));
    expect(shortIdle.current).toBe(true);
  });
});
