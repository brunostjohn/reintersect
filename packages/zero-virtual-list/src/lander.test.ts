import { ScrollWriteLedger } from "@reintersect/virtual-svelte";
import { beforeEach, describe, expect, test } from "vitest";
import { createScroller } from "#__test__/listHarness.svelte";
import { LANDER_MAX_WRITES, LANDER_STABLE_FRAMES, Lander, type LandingOutcome } from "./lander";

beforeEach(() => {
  document.body.innerHTML = "";
});

const mountLander = () => {
  const scroller = createScroller();
  scroller.setScrollHeight(5000);
  const ledger = new ScrollWriteLedger();
  const queue: Array<() => void> = [];
  const clock = { now: 0 };
  const lander = new Lander({
    getScrollElement: () => scroller.element,
    ledger,
    schedule: (step) => queue.push(step),
    now: () => clock.now,
  });
  const drain = (steps = 200) => {
    for (const _ of Array.from({ length: steps }).keys()) {
      const step = queue.shift();
      if (step === undefined) return;

      clock.now += 16;
      step();
    }
  };
  return { scroller, ledger, lander, queue, drain };
};

describe("Lander", () => {
  test("writes toward the target and lands within tolerance", () => {
    const { scroller, lander, drain } = mountLander();
    const outcomes: LandingOutcome[] = [];
    lander.land({ target: () => 1200, onDone: (outcome) => outcomes.push(outcome) });
    drain();

    expect(scroller.element.scrollTop).toBe(1200);
    expect(outcomes).toEqual(["landed"]);
    expect(lander.active).toBe(false);
  });

  test("smooth landings approach nearby targets and settle without exhausting write budget", () => {
    const { scroller, lander, drain } = mountLander();
    const outcomes: LandingOutcome[] = [];
    lander.land({ target: () => 600, smooth: true, onDone: (outcome) => outcomes.push(outcome) });

    drain(1);
    expect(scroller.element.scrollTop).toBeGreaterThan(0);
    expect(scroller.element.scrollTop).toBeLessThan(600);
    drain(5);
    expect(scroller.element.scrollTop).toBeLessThan(550);
    drain();

    expect(Math.abs(scroller.element.scrollTop - 600)).toBeLessThanOrEqual(1);
    expect(outcomes).toEqual(["landed"]);
  });

  test("reports each stable frame while parked on the target", () => {
    const { lander, drain } = mountLander();
    const stables: number[] = [];
    const outcomes: LandingOutcome[] = [];
    lander.land({
      target: () => 1200,
      onStable: (frames) => stables.push(frames),
      onDone: (outcome) => outcomes.push(outcome),
    });
    drain();

    expect(stables.at(0)).toBe(1);
    expect(stables.at(-1)).toBe(LANDER_STABLE_FRAMES);
    expect(outcomes).toEqual(["landed"]);
  });

  test("chases a moving target and caps the write budget", () => {
    const { lander, drain } = mountLander();
    const outcomes: LandingOutcome[] = [];
    const state = { target: 0 };
    lander.land({
      target: () => {
        state.target += 100;
        return state.target;
      },
      onDone: (outcome) => outcomes.push(outcome),
    });
    drain();

    expect(outcomes).toEqual(["capped"]);
  });

  test("aborts permanently on a user gesture", () => {
    const { scroller, lander, drain } = mountLander();
    const outcomes: LandingOutcome[] = [];
    const movingTarget = { value: 2000 };
    lander.land({ target: () => movingTarget.value, onDone: (outcome) => outcomes.push(outcome) });
    const writesBefore = scroller.writes.length;

    scroller.element.dispatchEvent(new Event("wheel"));
    movingTarget.value = 3000;
    drain();

    expect(outcomes).toEqual(["preempted"]);
    expect(scroller.writes.length).toBe(writesBefore);
    expect(lander.active).toBe(false);
  });

  test("survives scroll clamps and measurement echoes that are not gestures", () => {
    const { scroller, ledger, lander, drain } = mountLander();
    const outcomes: LandingOutcome[] = [];
    lander.land({ target: () => 1200, onDone: (outcome) => outcomes.push(outcome) });

    ledger.classify(999);
    drain();

    expect(outcomes).toEqual(["landed"]);
    expect(scroller.element.scrollTop).toBe(1200);
  });

  test("clamps the target into the scrollable range", () => {
    const { scroller, lander, drain } = mountLander();
    lander.land({ target: () => 999_999 });
    drain();

    expect(scroller.element.scrollTop).toBe(5000 - scroller.element.clientHeight);
  });

  test("a new landing cancels the previous one", () => {
    const { lander, drain } = mountLander();
    const outcomes: LandingOutcome[] = [];
    lander.land({ target: () => 500, onDone: (outcome) => outcomes.push(outcome) });
    lander.land({ target: () => 900, onDone: (outcome) => outcomes.push(outcome) });
    drain();

    expect(outcomes).toEqual(["cancelled", "landed"]);
  });

  test("waits without spending writes while the target is unresolved", () => {
    const { scroller, lander, drain, queue } = mountLander();
    const outcomes: LandingOutcome[] = [];
    const state = { ready: false };
    lander.land({
      target: () => (state.ready ? 800 : null),
      onDone: (outcome) => outcomes.push(outcome),
    });
    for (const _ of Array.from({ length: LANDER_MAX_WRITES + 4 }).keys()) {
      queue.shift()?.();
    }

    expect(scroller.writes).toHaveLength(0);

    state.ready = true;
    drain();

    expect(outcomes).toEqual(["landed"]);
    expect(scroller.element.scrollTop).toBe(800);
  });
});
