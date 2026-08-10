import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ScrollCalm } from "./scrollCalm.svelte";

const mountScrollCalm = () => {
  const scroller = document.createElement("div");
  document.body.append(scroller);

  const holder: { scrollCalm?: ScrollCalm } = {};
  const cleanup = $effect.root(() => {
    holder.scrollCalm = new ScrollCalm({ getElement: () => scroller });
  });
  flushSync();

  const { scrollCalm } = holder;
  if (!scrollCalm) throw new Error("Expected scroll calm state");

  let top = 0;
  const scrollBy = (px: number) => {
    top += px;
    Object.defineProperty(scroller, "scrollTop", { configurable: true, value: top });
    scroller.dispatchEvent(new Event("scroll"));
  };

  return {
    scrollCalm,
    scrollBy,
    cleanup: () => {
      cleanup();
      scroller.remove();
    },
  };
};

describe("ScrollCalm", () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: [
        "setTimeout",
        "clearTimeout",
        "requestAnimationFrame",
        "cancelAnimationFrame",
        "performance",
      ],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test("calm returns during a slow momentum tail without a full stop", () => {
    const { scrollCalm, scrollBy, cleanup } = mountScrollCalm();

    expect(scrollCalm.calm).toBe(true);

    vi.advanceTimersByTime(50);
    scrollBy(1000);
    expect(scrollCalm.calm).toBe(false);

    for (const _ of [1, 2, 3]) {
      vi.advanceTimersByTime(30);
      scrollBy(20);
      expect(scrollCalm.calm).toBe(false);
    }

    vi.advanceTimersByTime(30);
    scrollBy(20);
    expect(scrollCalm.calm).toBe(true);

    cleanup();
  });

  test("a fresh fast burst inside the tail re-suppresses calm", () => {
    const { scrollCalm, scrollBy, cleanup } = mountScrollCalm();

    vi.advanceTimersByTime(50);
    scrollBy(1000);
    for (const _ of [1, 2, 3, 4]) {
      vi.advanceTimersByTime(30);
      scrollBy(20);
    }
    expect(scrollCalm.calm).toBe(true);

    vi.advanceTimersByTime(30);
    scrollBy(500);
    expect(scrollCalm.calm).toBe(false);

    cleanup();
  });

  test("a full scroll stop restores calm through the scroll-end pipeline", () => {
    const { scrollCalm, scrollBy, cleanup } = mountScrollCalm();

    vi.advanceTimersByTime(50);
    scrollBy(1000);
    expect(scrollCalm.calm).toBe(false);

    vi.advanceTimersByTime(300);
    expect(scrollCalm.calm).toBe(true);

    cleanup();
  });
});
