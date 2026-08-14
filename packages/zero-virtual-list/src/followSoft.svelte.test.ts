import { flushSync } from "svelte";
import { beforeEach, describe, expect, test } from "vitest";
import { createScroller } from "#__test__/listHarness.svelte";
import { useFollowSoft } from "./followSoft.svelte";

beforeEach(() => {
  document.body.innerHTML = "";
});

const mountFollow = () => {
  const scroller = createScroller();
  const state = $state({ total: 0, enabled: true, slack: 600 });
  const dispose = $effect.root(() => {
    useFollowSoft({
      getScrollElement: () => scroller.element,
      total: () => state.total,
      enabled: () => state.enabled,
      slack: () => state.slack,
    });
  });
  flushSync();
  return { scroller, state, dispose };
};

describe("followSoft", () => {
  test("repins to the bottom when the list grows within slack", () => {
    const mounted = mountFollow();
    mounted.scroller.setScrollHeight(2000);
    mounted.scroller.gesture(1500);

    mounted.state.total = 5;
    flushSync();

    expect(mounted.scroller.writes.at(-1)).toEqual({ top: 2000, applied: 1600 });
    expect(mounted.scroller.element.scrollTop).toBe(1600);
    mounted.dispose();
  });

  test("stays parked when the reader is beyond slack", () => {
    const mounted = mountFollow();
    mounted.scroller.setScrollHeight(2000);
    mounted.scroller.gesture(500);

    mounted.state.total = 5;
    flushSync();

    expect(mounted.scroller.writes).toHaveLength(0);
    expect(mounted.scroller.element.scrollTop).toBe(500);
    mounted.dispose();
  });

  test("ignores growth while disabled and does not pin on a bare enable flip", () => {
    const mounted = mountFollow();
    mounted.scroller.setScrollHeight(2000);
    mounted.scroller.gesture(1500);
    mounted.state.enabled = false;
    flushSync();

    mounted.state.total = 5;
    flushSync();

    expect(mounted.scroller.writes).toHaveLength(0);

    mounted.state.enabled = true;
    flushSync();

    expect(mounted.scroller.writes).toHaveLength(0);
    mounted.dispose();
  });

  test("never writes on shrinking or unchanged totals", () => {
    const mounted = mountFollow();
    mounted.scroller.setScrollHeight(2000);
    mounted.scroller.gesture(1500);
    mounted.state.total = 5;
    flushSync();
    mounted.scroller.writes.length = 0;

    mounted.state.total = 3;
    flushSync();

    expect(mounted.scroller.writes).toHaveLength(0);
    mounted.dispose();
  });
});
