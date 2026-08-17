import { ScrollWriteLedger } from "@reintersect/virtual-svelte";
import { flushSync } from "svelte";
import { beforeEach, describe, expect, test } from "vitest";
import { createScroller } from "#__test__/listHarness.svelte";
import { OverlayPin } from "./overlayPin.svelte";

beforeEach(() => {
  document.body.innerHTML = "";
});

const mountPin = () => {
  const scroller = createScroller();
  const ledger = new ScrollWriteLedger();
  const state = $state({ top: 500 as number | null, active: true, scrollMargin: 100 });
  const dispose = $effect.root(() => {
    new OverlayPin(
      {
        getScrollElement: () => scroller.element,
        ledger,
        scrollMargin: () => state.scrollMargin,
      },
      {
        top: () => state.top,
        active: () => state.active,
      },
    );
  });
  flushSync();
  return { scroller, state, ledger, dispose };
};

describe("OverlayPin", () => {
  test("restores the viewport position when the pinned top jumps", () => {
    const mounted = mountPin();
    mounted.scroller.setScrollHeight(3000);
    mounted.scroller.gesture(400);

    mounted.scroller.setScrollHeight(3200);
    mounted.state.top = 699;
    flushSync();

    expect(mounted.scroller.writes.at(-1)).toEqual({ top: 599, applied: 599 });
    expect(mounted.scroller.element.scrollTop).toBe(599);
    mounted.dispose();
  });

  test("compensates from the post-scroll baseline after a user gesture", () => {
    const mounted = mountPin();
    mounted.scroller.setScrollHeight(3000);
    mounted.scroller.gesture(400);
    mounted.scroller.gesture(300);

    mounted.state.top = 550;
    flushSync();

    expect(mounted.scroller.writes.at(-1)).toEqual({ top: 350, applied: 350 });
    mounted.dispose();
  });

  test("skips the write when a core adjustment already restored the position", () => {
    const mounted = mountPin();
    mounted.scroller.setScrollHeight(3000);
    mounted.scroller.gesture(400);

    mounted.scroller.element.scrollTop = 599;
    mounted.state.top = 699;
    flushSync();

    expect(mounted.scroller.writes).toHaveLength(0);
    expect(mounted.scroller.element.scrollTop).toBe(599);
    mounted.dispose();
  });

  test("never writes while inactive and rebaselines on reactivation", () => {
    const mounted = mountPin();
    mounted.scroller.setScrollHeight(3000);
    mounted.scroller.gesture(400);
    mounted.state.active = false;
    flushSync();

    mounted.state.top = 900;
    flushSync();
    expect(mounted.scroller.writes).toHaveLength(0);

    mounted.state.active = true;
    flushSync();
    mounted.state.top = 1000;
    flushSync();

    expect(mounted.scroller.writes.at(-1)).toEqual({ top: 500, applied: 500 });
    mounted.dispose();
  });

  test("leaves the viewport alone when the pinned content is far off screen", () => {
    const mounted = mountPin();
    mounted.scroller.setScrollHeight(6000);
    mounted.state.active = false;
    flushSync();
    mounted.state.top = 4000;
    flushSync();
    mounted.state.active = true;
    flushSync();
    mounted.scroller.gesture(400);

    mounted.state.top = 4300;
    flushSync();

    expect(mounted.scroller.writes).toHaveLength(0);
    mounted.dispose();
  });

  test("clamps the restored offset to the valid scroll range", () => {
    const mounted = mountPin();
    mounted.scroller.setScrollHeight(1200);
    mounted.scroller.gesture(200);

    mounted.state.top = 100;
    flushSync();

    expect(mounted.scroller.writes.at(-1)).toEqual({ top: 0, applied: 0 });
    mounted.dispose();
  });

  test("clears the baseline when the pinned top vanishes", () => {
    const mounted = mountPin();
    mounted.scroller.setScrollHeight(3000);
    mounted.scroller.gesture(400);
    mounted.state.top = null;
    flushSync();

    mounted.state.top = 900;
    flushSync();

    expect(mounted.scroller.writes).toHaveLength(0);
    mounted.dispose();
  });
});
