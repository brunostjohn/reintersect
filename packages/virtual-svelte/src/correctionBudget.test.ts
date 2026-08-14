import { describe, expect, test } from "vitest";
import { CorrectionBudget } from "./correctionBudget";

function createBudget() {
  const writes: number[] = [];
  const frames: Array<() => void> = [];
  const budget = new CorrectionBudget({
    write: (delta) => writes.push(delta),
    schedule: (run) => frames.push(run),
  });
  const runFrame = () => {
    const run = frames.shift();
    if (run === undefined) throw new Error("no frame scheduled");

    run();
  };
  return { budget, writes, frames, runFrame };
}

describe("CorrectionBudget", () => {
  test("coalesces same-frame corrections into one physical write", () => {
    const { budget, writes, frames, runFrame } = createBudget();
    budget.submit(5);
    budget.submit(3);
    budget.submit(-2);

    expect(frames.length).toBe(1);
    expect(writes).toEqual([]);

    runFrame();

    expect(writes).toEqual([6]);
    expect(budget.pending).toBe(false);
  });

  test("a zero-sum frame issues no physical write", () => {
    const { budget, writes, runFrame } = createBudget();
    budget.submit(5);
    budget.submit(-5);
    runFrame();

    expect(writes).toEqual([]);
  });

  test("schedules a fresh frame after each flush", () => {
    const { budget, writes, frames, runFrame } = createBudget();
    budget.submit(4);
    runFrame();
    budget.submit(2);

    expect(frames.length).toBe(1);

    runFrame();

    expect(writes).toEqual([4, 2]);
  });

  test("diverts the frame's delta instead of writing while the divert predicate holds", () => {
    const writes: number[] = [];
    const diverted: number[] = [];
    const frames: Array<() => void> = [];
    const held = { value: true };
    const budget = new CorrectionBudget({
      write: (delta) => writes.push(delta),
      divert: (delta) => {
        if (!held.value) return false;

        diverted.push(delta);
        return true;
      },
      schedule: (run) => frames.push(run),
    });

    budget.submit(14);
    frames.shift()?.();

    expect(writes).toEqual([]);
    expect(diverted).toEqual([14]);

    held.value = false;
    budget.submit(-4);
    frames.shift()?.();

    expect(writes).toEqual([-4]);
    expect(budget.signAlternations).toBe(0);
  });

  test("drain hands off the pending delta and the stale frame no-ops", () => {
    const { budget, writes, runFrame } = createBudget();
    budget.submit(9);

    expect(budget.drain()).toBe(9);

    runFrame();

    expect(writes).toEqual([]);
    expect(budget.drain()).toBe(0);
  });

  test("flags sign alternation across physical corrections", () => {
    const { budget, runFrame } = createBudget();
    budget.submit(5);
    runFrame();
    budget.submit(-3);
    runFrame();
    budget.submit(2);
    runFrame();

    expect(budget.signAlternations).toBe(2);

    budget.submit(6);
    runFrame();

    expect(budget.signAlternations).toBe(2);
  });
});
