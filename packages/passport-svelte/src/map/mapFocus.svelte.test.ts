import type { PassportCapture } from "#types.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makePassportFixture, PASSPORT_FIXTURES } from "#fixtures/passportFixtures.ts";
import { BANDS, NODE_TYPES } from "#model/constants.ts";
import { toScene } from "#model/scene.ts";
import { focusAnnouncement, focusKeep } from "./focusCard";
import { MapFocus } from "./mapFocus.svelte";

const capture = vi.fn<PassportCapture>();

const SCENE = toScene(makePassportFixture(PASSPORT_FIXTURES.thin));

const DWELL_MS = 800;

const TAU_MS = 140;

const FIRST = 3;

const SECOND = 5;

const cleanups: (() => void)[] = [];

const mount = () => {
  const focus = new MapFocus(SCENE, capture);

  cleanups.push(() => focus.destroy());

  return focus;
};

const settle = (focus: MapFocus) => {
  for (const _frame of Array.from({ length: 120 })) focus.step(16);
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();

  capture.mockReset();
  vi.useRealTimers();
});

describe("MapFocus selection", () => {
  it("starts empty", () => {
    const focus = mount();

    expect(focus.index).toBeNull();
    expect(focus.announcement).toBe("");
    expect(focus.settling).toBe(false);
    expect(focus.frame).toStrictEqual({ shown: null, amount: 0, keep: null, sinceMs: 0 });
  });

  it("shows the selected node, lights its neighbours and announces it", () => {
    const focus = mount();

    focus.select(FIRST, "pointer");

    expect(focus.index).toBe(FIRST);
    expect(focus.announcement).toBe(focusAnnouncement(SCENE, FIRST));
    expect(focus.frame).toStrictEqual({
      shown: FIRST,
      amount: 0,
      keep: focusKeep(SCENE, FIRST),
      sinceMs: 0,
    });
  });

  it("eases the amount towards one with a 140ms time constant", () => {
    const focus = mount();

    focus.select(FIRST, "pointer");
    focus.step(TAU_MS);

    expect(focus.frame.amount).toBeCloseTo(1 - Math.exp(-1), 6);
    expect(focus.settling).toBe(true);

    settle(focus);

    expect(focus.frame.amount).toBeGreaterThan(0.995);
    expect(focus.settling).toBe(false);
  });

  it("counts time since the current selection and restarts it on a hop", () => {
    const focus = mount();

    focus.select(FIRST, "pointer");
    focus.step(16);
    focus.step(24);

    expect(focus.frame.sinceMs).toBe(40);

    const { amount } = focus.frame;

    focus.select(SECOND, "card");

    expect(focus.frame).toMatchObject({ shown: SECOND, amount, sinceMs: 0 });

    focus.step(10);

    expect(focus.frame.sinceMs).toBe(10);
  });

  it("ignores a repeat selection of the focused node", () => {
    const focus = mount();

    focus.select(FIRST, "pointer");
    focus.step(50);
    focus.select(FIRST, "keyboard");

    expect(focus.frame.sinceMs).toBe(50);
  });

  it("keeps showing a cleared node until it fades below one percent", () => {
    const focus = mount();

    focus.select(FIRST, "pointer");
    settle(focus);
    focus.clear();

    expect(focus.index).toBeNull();
    expect(focus.announcement).toBe("");
    expect(focus.settling).toBe(true);

    focus.step(TAU_MS);

    expect(focus.frame).toMatchObject({ shown: FIRST, keep: focusKeep(SCENE, FIRST) });

    settle(focus);

    expect(focus.frame).toMatchObject({ shown: null, keep: null });
    expect(focus.frame.amount).toBeLessThan(0.01);
    expect(focus.settling).toBe(false);
  });
});

describe("MapFocus analytics", () => {
  it("captures a focus only after it dwells for 800ms, counting each one", () => {
    const focus = mount();

    focus.select(FIRST, "pointer");
    vi.advanceTimersByTime(DWELL_MS - 1);
    focus.select(SECOND, "keyboard");
    vi.advanceTimersByTime(DWELL_MS - 1);

    expect(capture).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);

    expect(capture).toHaveBeenCalledOnce();
    expect(capture).toHaveBeenLastCalledWith("passport_map_focused", {
      node_type: NODE_TYPES[SCENE.type[SECOND]],
      band: BANDS[SCENE.band[SECOND]],
      via: "keyboard",
      focus_ordinal: 1,
    });

    focus.select(FIRST, "card");
    vi.advanceTimersByTime(DWELL_MS);

    expect(capture).toHaveBeenCalledTimes(2);
    expect(capture).toHaveBeenLastCalledWith("passport_map_focused", {
      node_type: NODE_TYPES[SCENE.type[FIRST]],
      band: BANDS[SCENE.band[FIRST]],
      via: "card",
      focus_ordinal: 2,
    });
  });

  it("drops a focus that is cleared or destroyed before it dwells", () => {
    const focus = mount();

    focus.select(FIRST, "pointer");
    vi.advanceTimersByTime(DWELL_MS / 2);
    focus.clear();
    vi.advanceTimersByTime(DWELL_MS * 2);
    focus.select(SECOND, "pointer");
    focus.destroy();
    vi.advanceTimersByTime(DWELL_MS * 2);

    expect(capture).not.toHaveBeenCalled();
  });
});
