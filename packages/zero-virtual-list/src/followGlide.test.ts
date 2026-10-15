import { ScrollWriteLedger } from "@reintersect/virtual-svelte";
import { beforeEach, describe, expect, test } from "vitest";
import { createScroller, VIEWPORT_HEIGHT } from "#__test__/listHarness.svelte";
import { FollowGlide } from "./followGlide";

const FRAME_MS = 16;

interface HarnessOptions {
  scrollHeight?: number;
  offset?: number;
}

const mountGlide = ({ scrollHeight = 2000, offset = 1500 }: HarnessOptions = {}) => {
  const scroller = createScroller();
  const ledger = new ScrollWriteLedger();
  const clock = { now: 0 };
  const allowed = { value: true };
  const pending: Array<() => void> = [];

  scroller.setScrollHeight(scrollHeight);
  scroller.element.scrollTop = offset;

  const glide = new FollowGlide({
    ledger: () => ledger,
    allowed: () => allowed.value,
    target: (element) => Math.max(element.scrollTop, element.scrollHeight - element.clientHeight),
    schedule: (step) => {
      pending.push(step);
    },
    now: () => clock.now,
  });

  const frame = (elapsed = FRAME_MS) => {
    clock.now += elapsed;
    for (const step of pending.splice(0, pending.length)) step();
  };

  return { scroller, glide, frame, pending, allowed };
};

const offsetOf = (scroller: ReturnType<typeof createScroller>) => scroller.element.scrollTop;

beforeEach(() => {
  document.body.innerHTML = "";
});

describe("FollowGlide", () => {
  test("closes the distance across frames instead of one write", () => {
    const { scroller, glide, frame } = mountGlide();

    glide.start(scroller.element);
    frame();

    expect(scroller.writes).toHaveLength(1);
    expect(offsetOf(scroller)).toBeCloseTo(1500 + 100 * (1 - Math.exp(-FRAME_MS / 90)), 5);

    frame();
    frame();

    expect(scroller.writes).toHaveLength(3);
    expect(offsetOf(scroller)).toBeGreaterThan(1540);
    expect(offsetOf(scroller)).toBeLessThan(1600);
  });

  test("settles on the end and stops scheduling", () => {
    const { scroller, glide, frame, pending } = mountGlide();

    glide.start(scroller.element);
    for (const _ of Array.from({ length: 40 }).keys()) frame();

    expect(offsetOf(scroller)).toBe(1600);
    expect(glide.running).toBe(false);
    expect(pending).toHaveLength(0);
  });

  test("matches the growth velocity once it has caught up", () => {
    const { scroller, glide, frame } = mountGlide({ scrollHeight: 2000, offset: 1600 });
    const growth = 20;

    glide.start(scroller.element);
    for (const index of Array.from({ length: 60 }).keys()) {
      scroller.setScrollHeight(2000 + growth * (index + 1));
      frame();
    }

    const settled = offsetOf(scroller);
    scroller.setScrollHeight(scroller.element.scrollHeight + growth);
    frame();

    expect(offsetOf(scroller) - settled).toBeCloseTo(growth, 1);
    expect(scroller.element.scrollHeight - offsetOf(scroller) - VIEWPORT_HEIGHT).toBeLessThan(150);
  });

  test.each([2, 10])("travels the same distance across %i-frame delays", (frames) => {
    const steady = mountGlide();
    const dropped = mountGlide();

    steady.glide.start(steady.scroller.element);
    for (const _ of Array.from({ length: frames }).keys()) steady.frame();

    dropped.glide.start(dropped.scroller.element);
    dropped.frame(FRAME_MS * frames);

    expect(offsetOf(dropped.scroller)).toBeCloseTo(offsetOf(steady.scroller), 5);
  });

  test("catches up after a one-second frame stall", () => {
    const { scroller, glide, frame, pending } = mountGlide({ scrollHeight: 16_000, offset: 0 });

    glide.start(scroller.element);
    frame(1000);

    expect(offsetOf(scroller)).toBeGreaterThan(15_599.5);
    expect(offsetOf(scroller)).toBeLessThanOrEqual(15_600);
    frame();
    expect(offsetOf(scroller)).toBe(15_600);
    expect(pending).toHaveLength(0);
  });

  test("stops the moment the follow is released", () => {
    const { scroller, glide, frame, allowed, pending } = mountGlide();

    glide.start(scroller.element);
    frame();
    allowed.value = false;
    frame();

    expect(scroller.writes).toHaveLength(1);
    expect(glide.running).toBe(false);
    expect(pending).toHaveLength(0);
  });

  test("lands the exact end rather than crawling in sub-pixel steps", () => {
    const { scroller, glide, frame } = mountGlide({ offset: 1599.6 });

    glide.start(scroller.element);
    frame();

    expect(scroller.writes).toEqual([{ top: 1600, applied: 1600 }]);
    expect(glide.running).toBe(false);
  });

  test("never writes upward when the content shrinks under it", () => {
    const { scroller, glide, frame } = mountGlide();

    glide.start(scroller.element);
    scroller.setScrollHeight(1600);
    frame();

    expect(scroller.writes).toHaveLength(0);
    expect(offsetOf(scroller)).toBe(1500);
    expect(glide.running).toBe(false);
  });

  test("a restart while running does not double the frame rate", () => {
    const { scroller, glide, frame, pending } = mountGlide();

    glide.start(scroller.element);
    glide.start(scroller.element);

    expect(pending).toHaveLength(1);

    frame();

    expect(scroller.writes).toHaveLength(1);
  });

  test("stays put after stop", () => {
    const { scroller, glide, frame } = mountGlide();

    glide.start(scroller.element);
    glide.stop();
    frame();
    frame();

    expect(scroller.writes).toHaveLength(0);
  });
});
