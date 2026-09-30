import type { FollowMotion } from "./props";
import { recordedScrollTo, ScrollWriteLedger } from "@reintersect/virtual-svelte";
import { render } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { beforeEach, describe, expect, test } from "vitest";
import { createScroller, fireResize, installResizeObserver } from "#__test__/listHarness.svelte";
import EndFollowKeyboard from "./EndFollowKeyboard.test.svelte";
import { EndFollow } from "./endFollow.svelte";

beforeEach(() => {
  installResizeObserver();
  document.body.innerHTML = "";
});

const FRAME_MS = 16;

const mountEndFollow = (motion: FollowMotion = "instant", engageAway?: () => boolean) => {
  const scroller = createScroller();
  const list = document.createElement("div");
  scroller.element.append(list);
  const ledger = new ScrollWriteLedger();
  const classify = () => {
    ledger.classify(scroller.element.scrollTop);
  };
  scroller.element.addEventListener("scroll", classify, { passive: true });
  const clock = { now: 0 };
  const pending: Array<() => void> = [];
  const state = $state({ enabled: true, scrollerElement: scroller.element, list });
  const follow = { current: null as EndFollow | null };
  const cleanup = $effect.root(() => {
    follow.current = new EndFollow({
      getScrollElement: () => state.scrollerElement,
      getListElement: () => state.list,
      ledger: () => ledger,
      enabled: () => state.enabled,
      engageAway,
      motion: () => motion,
      schedule: (step) => {
        pending.push(step);
      },
      now: () => clock.now,
    });
  });
  flushSync();

  const wheel = () => {
    state.scrollerElement.dispatchEvent(new Event("wheel"));
  };
  const frame = () => {
    clock.now += FRAME_MS;
    for (const step of pending.splice(0, pending.length)) step();
  };
  const land = (target: number) => {
    recordedScrollTo({ ledger, element: scroller.element, target });
    scroller.writes.length = 0;
  };

  return {
    scroller,
    list,
    state,
    wheel,
    frame,
    land,
    holdEnd: () => follow.current?.holdEnd(),
    advance: (ms: number) => {
      clock.now += ms;
    },
    pending,
    cleanup: () => {
      scroller.element.removeEventListener("scroll", classify);
      cleanup();
    },
  };
};

interface LayoutReads {
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
}

const countLayoutReads = (element: HTMLElement) => {
  const reads: LayoutReads = { scrollTop: 0, scrollHeight: 0, clientHeight: 0 };
  for (const key of Object.keys(reads) as Array<keyof LayoutReads>) {
    const descriptor = Object.getOwnPropertyDescriptor(element, key);
    const read = descriptor?.get;
    if (descriptor === undefined || read === undefined) continue;

    Object.defineProperty(element, key, {
      ...descriptor,
      get: () => {
        reads[key] += 1;
        return read.call(element);
      },
    });
  }

  return reads;
};

const mountCounted = () => {
  const scroller = createScroller();
  const list = document.createElement("div");
  scroller.element.append(list);
  const ledger = new ScrollWriteLedger();
  const cleanup = $effect.root(() => {
    new EndFollow({
      getScrollElement: () => scroller.element,
      getListElement: () => list,
      ledger: () => ledger,
      enabled: () => true,
    });
  });
  flushSync();

  return { scroller, list, ledger, reads: countLayoutReads(scroller.element), cleanup };
};

const settleRecordedWrite = (harness: ReturnType<typeof mountCounted>, target: number) => {
  harness.scroller.setScrollHeight(2000);
  harness.scroller.element.scrollTop = target;
  harness.ledger.record(target);
  harness.ledger.classify(target);
};

const pinToEnd = (harness: ReturnType<typeof mountEndFollow>) => {
  harness.scroller.setScrollHeight(2000);
  fireResize(harness.list, 2000);
  harness.scroller.writes.length = 0;
};

const settleLanding = (harness: ReturnType<typeof mountEndFollow>, landedAt: number) => {
  harness.state.enabled = false;
  flushSync();
  harness.scroller.setScrollHeight(2000);
  harness.scroller.gesture(landedAt);
  harness.state.enabled = true;
  flushSync();
};

describe("EndFollow", () => {
  test.each(["Enter", " "])(
    "preserves delegated %j key cancellation and toggles once",
    async (key) => {
      const view = render(EndFollowKeyboard);
      const trigger = view.getByRole("button");
      const keydown = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });

      trigger.focus();
      trigger.dispatchEvent(keydown);
      trigger.dispatchEvent(new KeyboardEvent("keyup", { key, bubbles: true }));
      if (!keydown.defaultPrevented) trigger.click();
      flushSync();

      expect(keydown.defaultPrevented).toBe(true);
      expect(trigger.getAttribute("aria-expanded")).toBe("true");

      await view.unmount();
    },
  );

  test("pins to the end on sizer growth and skips sub-pixel corrections", () => {
    const { scroller, list, cleanup } = mountEndFollow();
    scroller.setScrollHeight(2000);
    fireResize(list, 2000);

    expect(scroller.writes).toEqual([{ top: 1600, applied: 1600 }]);

    scroller.gesture(1599.5);
    fireResize(list, 2000);

    expect(scroller.writes).toHaveLength(1);
    cleanup();
  });

  test("growth scrolls never release the pin without a gesture", () => {
    const { scroller, list, cleanup } = mountEndFollow();
    scroller.setScrollHeight(2000);
    fireResize(list, 2000);

    scroller.setScrollHeight(2600);
    fireResize(list, 2600);

    expect(scroller.writes).toEqual([
      { top: 1600, applied: 1600 },
      { top: 2200, applied: 2200 },
    ]);
    cleanup();
  });

  test("a gesture that leaves the end releases the pin until the reader returns", () => {
    const { scroller, list, wheel, cleanup } = mountEndFollow();
    scroller.setScrollHeight(2000);
    fireResize(list, 2000);

    wheel();
    scroller.gesture(1000);
    scroller.setScrollHeight(2400);
    fireResize(list, 2400);

    expect(scroller.writes).toHaveLength(1);

    scroller.gesture(1990);
    scroller.setScrollHeight(2600);
    fireResize(list, 2600);

    expect(scroller.writes).toHaveLength(2);
    expect(scroller.writes.at(-1)).toEqual({ top: 2200, applied: 2200 });
    cleanup();
  });

  test("returning to the end cancels trailing wheel without repinning a later scroll", () => {
    const harness = mountEndFollow();
    harness.scroller.setScrollHeight(2000);
    fireResize(harness.list, 2000);
    harness.wheel();
    harness.scroller.gesture(1000);

    harness.holdEnd();
    harness.land(1600);
    const trailingWheel = new WheelEvent("wheel", { cancelable: true });
    harness.scroller.element.dispatchEvent(trailingWheel);
    expect(trailingWheel.defaultPrevented).toBe(true);

    harness.scroller.element.scrollTop = 900;
    harness.scroller.element.dispatchEvent(new Event("scroll"));
    expect(harness.scroller.element.scrollTop).toBe(900);
    expect(harness.scroller.writes).toHaveLength(0);

    harness.scroller.element.dispatchEvent(new Event("touchstart"));
    harness.scroller.element.scrollTop = 900;
    harness.scroller.element.dispatchEvent(new Event("scroll"));
    expect(harness.scroller.element.scrollTop).toBe(900);

    harness.holdEnd();
    harness.advance(149);
    harness.scroller.setScrollHeight(2100);
    fireResize(harness.list, 2100);
    harness.advance(2);
    const freshWheel = new WheelEvent("wheel", { cancelable: true });
    harness.scroller.element.dispatchEvent(freshWheel);
    expect(freshWheel.defaultPrevented).toBe(false);
    harness.cleanup();
  });

  test("away survives re-wiring with the same scroller", () => {
    const { scroller, list, state, wheel, cleanup } = mountEndFollow();
    scroller.setScrollHeight(2000);
    fireResize(list, 2000);
    wheel();
    scroller.gesture(1000);

    state.enabled = false;
    flushSync();
    state.enabled = true;
    flushSync();
    scroller.setScrollHeight(2400);
    fireResize(list, 2400);

    expect(scroller.writes).toHaveLength(1);
    cleanup();
  });

  test("away survives a list element swap", () => {
    const { scroller, list, state, wheel, cleanup } = mountEndFollow();
    scroller.setScrollHeight(2000);
    fireResize(list, 2000);
    wheel();
    scroller.gesture(1000);

    const replacement = document.createElement("div");
    scroller.element.append(replacement);
    state.list = replacement;
    flushSync();
    scroller.setScrollHeight(2400);
    fireResize(replacement, 2400);

    expect(scroller.writes).toHaveLength(1);
    cleanup();
  });

  test("a new scroller resets away and boot-pins", () => {
    const { scroller, list, state, wheel, cleanup } = mountEndFollow();
    scroller.setScrollHeight(2000);
    fireResize(list, 2000);
    wheel();
    scroller.gesture(1000);

    const next = createScroller();
    next.element.append(state.list);
    next.setScrollHeight(3000);
    state.scrollerElement = next.element;
    flushSync();
    fireResize(list, 3000);

    expect(next.writes).toEqual([{ top: 2600, applied: 2600 }]);
    cleanup();
  });

  test("an engagement behind a settled permalink landing starts away and never yanks", () => {
    const harness = mountEndFollow("instant", () => true);
    settleLanding(harness, 800);

    harness.scroller.setScrollHeight(2400);
    fireResize(harness.list, 2400);

    expect(harness.scroller.writes).toHaveLength(0);
    harness.cleanup();
  });

  test("the follow re-arms once the reader returns to the end after a landing", () => {
    const harness = mountEndFollow("instant", () => true);
    settleLanding(harness, 800);
    harness.scroller.setScrollHeight(2400);
    fireResize(harness.list, 2400);

    harness.scroller.gesture(2000);
    harness.scroller.setScrollHeight(2800);
    fireResize(harness.list, 2800);

    expect(harness.scroller.writes).toEqual([{ top: 2400, applied: 2400 }]);
    harness.cleanup();
  });

  test("a landing that settles at the end still waits for the reader before re-arming", () => {
    const harness = mountEndFollow("instant", () => true);
    settleLanding(harness, 1600);

    harness.scroller.setScrollHeight(2400);
    fireResize(harness.list, 2400);

    expect(harness.scroller.writes).toHaveLength(0);

    harness.scroller.gesture(2000);
    harness.scroller.setScrollHeight(2800);
    fireResize(harness.list, 2800);

    expect(harness.scroller.writes).toEqual([{ top: 2400, applied: 2400 }]);
    harness.cleanup();
  });

  test("an engagement over a collapsed run holds the pin as the brackets grow", () => {
    const harness = mountEndFollow("instant", () => true);
    harness.scroller.setScrollHeight(240);
    fireResize(harness.list, 240);
    harness.scroller.setScrollHeight(2600);
    harness.land(1100);

    fireResize(harness.list, 2600);

    expect(harness.scroller.writes).toHaveLength(0);
    harness.cleanup();
  });

  test("a recorded write that lands at the end never re-arms the follow", () => {
    const harness = mountEndFollow("instant", () => true);
    settleLanding(harness, 800);

    harness.land(1600);
    harness.scroller.setScrollHeight(2400);
    fireResize(harness.list, 2400);

    expect(harness.scroller.writes).toHaveLength(0);
    harness.cleanup();
  });

  test("a reader scroll to the end re-arms the follow a recorded write could not", () => {
    const harness = mountEndFollow("instant", () => true);
    settleLanding(harness, 800);
    harness.land(1600);

    harness.scroller.gesture(1590);
    harness.scroller.setScrollHeight(2400);
    fireResize(harness.list, 2400);

    expect(harness.scroller.writes).toEqual([{ top: 2000, applied: 2000 }]);
    harness.cleanup();
  });

  test("a recorded write that rises inside the gesture window keeps the follow armed", () => {
    const harness = mountEndFollow();
    pinToEnd(harness);

    harness.wheel();
    harness.land(1200);
    harness.scroller.setScrollHeight(2600);
    fireResize(harness.list, 2600);

    expect(harness.scroller.writes).toEqual([{ top: 2200, applied: 2200 }]);
    harness.cleanup();
  });

  test("damped growth glides to the end across frames", () => {
    const harness = mountEndFollow("damped");
    pinToEnd(harness);

    harness.scroller.setScrollHeight(2150);
    fireResize(harness.list, 2150);

    expect(harness.scroller.writes).toHaveLength(0);

    harness.frame();

    expect(harness.scroller.writes).toHaveLength(1);
    expect(harness.scroller.element.scrollTop).toBeGreaterThan(1600);
    expect(harness.scroller.element.scrollTop).toBeLessThan(1650);

    for (const _ of Array.from({ length: 40 }).keys()) harness.frame();

    expect(harness.scroller.element.scrollTop).toBe(1750);
    harness.cleanup();
  });

  test("damped growth beyond half a viewport still lands in one write", () => {
    const harness = mountEndFollow("damped");
    pinToEnd(harness);

    harness.scroller.setScrollHeight(2600);
    fireResize(harness.list, 2600);

    expect(harness.scroller.writes).toEqual([{ top: 2200, applied: 2200 }]);
    expect(harness.pending).toHaveLength(0);
    harness.cleanup();
  });

  test("a live gesture hands the pin back to the instant path", () => {
    const harness = mountEndFollow("damped");
    pinToEnd(harness);

    harness.scroller.setScrollHeight(2150);
    fireResize(harness.list, 2150);

    expect(harness.pending).toHaveLength(1);

    harness.wheel();
    for (const _ of Array.from({ length: 5 }).keys()) harness.frame();

    expect(harness.scroller.writes).toHaveLength(0);

    fireResize(harness.list, 2150);

    expect(harness.scroller.writes).toEqual([{ top: 1750, applied: 1750 }]);
    harness.cleanup();
  });

  test("a downward scroll inside the gesture window does not release the pin", () => {
    const harness = mountEndFollow();
    pinToEnd(harness);

    harness.scroller.setScrollHeight(3000);
    harness.wheel();
    harness.scroller.gesture(1800);
    fireResize(harness.list, 3000);

    expect(harness.scroller.writes).toEqual([{ top: 2600, applied: 2600 }]);
    harness.cleanup();
  });

  test("an upward gesture still releases the pin mid-glide", () => {
    const harness = mountEndFollow("damped");
    pinToEnd(harness);

    harness.scroller.setScrollHeight(2150);
    fireResize(harness.list, 2150);
    harness.frame();
    harness.wheel();
    harness.scroller.gesture(1000);
    for (const _ of Array.from({ length: 40 }).keys()) harness.frame();

    expect(harness.scroller.element.scrollTop).toBe(1000);
    harness.cleanup();
  });

  test("a released pin abandons the glide on the next growth", () => {
    const harness = mountEndFollow("damped");
    pinToEnd(harness);
    harness.wheel();
    harness.scroller.gesture(1000);

    harness.scroller.setScrollHeight(2150);
    fireResize(harness.list, 2150);
    harness.frame();

    expect(harness.scroller.writes).toHaveLength(0);
    harness.cleanup();
  });

  test("a recorded write reads no layout on its own scroll event", () => {
    const harness = mountCounted();
    settleRecordedWrite(harness, 1600);
    const reads = { ...harness.reads };

    harness.scroller.element.dispatchEvent(new Event("scroll"));

    expect(harness.reads).toEqual(reads);
    harness.cleanup();
  });

  test("a reader scroll after a recorded write measures and releases the pin", () => {
    const harness = mountCounted();
    settleRecordedWrite(harness, 1600);
    harness.scroller.element.dispatchEvent(new Event("scroll"));
    const measured = harness.reads.scrollTop;

    harness.scroller.element.dispatchEvent(new Event("wheel"));
    harness.scroller.gesture(900);

    expect(harness.reads.scrollTop).toBeGreaterThan(measured);

    harness.scroller.setScrollHeight(2600);
    fireResize(harness.list, 2600);

    expect(harness.scroller.writes).toHaveLength(0);
    harness.cleanup();
  });

  test("viewport resizes re-pin while at the end", () => {
    const { scroller, list, cleanup } = mountEndFollow();
    scroller.setScrollHeight(2000);
    fireResize(list, 2000);

    scroller.setScrollHeight(2600);
    fireResize(scroller.element, 400);

    expect(scroller.writes.at(-1)).toEqual({ top: 2200, applied: 2200 });
    cleanup();
  });
});
