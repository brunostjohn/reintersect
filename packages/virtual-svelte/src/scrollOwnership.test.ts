import type { ProgOwner } from "./types";
import { describe, expect, test } from "vitest";
import { CorrectionBudget } from "./correctionBudget";
import { type GateFlushContext, GestureGate } from "./gestureGate";
import { createWritePaths, ScrollOwnership } from "./scrollOwnership";

const OWNERS: readonly ProgOwner[] = ["restore", "permalink", "jump", "initialEnd", "followEnd"];

const rank = (owner: ProgOwner) => OWNERS.indexOf(owner);

describe("ScrollOwnership", () => {
  test("every owner acquires from userIdle, followEnd only after settle within slack", () => {
    for (const owner of OWNERS) {
      const ownership = new ScrollOwnership();

      expect(ownership.acquire(owner)).toBe(owner !== "followEnd");

      const slacked = new ScrollOwnership();
      slacked.settle({ withinEndSlack: true });

      expect(slacked.acquire(owner)).toBe(true);
      expect(slacked.ownedBy(owner)).toBe(true);
    }
  });

  test("acquisition matrix: strictly higher priority preempts and aborts, everything else is denied", () => {
    for (const active of OWNERS) {
      for (const incoming of OWNERS) {
        const ownership = new ScrollOwnership();
        ownership.settle({ withinEndSlack: true });
        const aborted: ProgOwner[] = [];

        expect(ownership.acquire(active, { abort: () => aborted.push(active) })).toBe(true);

        ownership.settle({ withinEndSlack: true });
        const granted = ownership.acquire(incoming, { abort: () => aborted.push(incoming) });
        const expected = rank(incoming) < rank(active);

        expect(granted).toBe(expected);
        expect(aborted).toEqual(expected ? [active] : []);
        expect(ownership.ownedBy(expected ? incoming : active)).toBe(true);
      }
    }
  });

  test("a user event preempts the active prog owner, fires its abort once, and blocks acquisition", () => {
    const ownership = new ScrollOwnership();
    const aborted: string[] = [];
    ownership.acquire("permalink", { abort: () => aborted.push("permalink") });

    ownership.userEvent({ input: "wheel" });

    expect(aborted).toEqual(["permalink"]);
    expect(ownership.state).toEqual({ kind: "userScrolling", input: "wheel", momentum: false });
    expect(ownership.acquire("restore")).toBe(false);

    ownership.userEvent({ input: "touch", momentum: true });

    expect(aborted).toEqual(["permalink"]);
    expect(ownership.state).toEqual({ kind: "userScrolling", input: "touch", momentum: true });
  });

  test("release only by the active owner returns to userIdle", () => {
    const ownership = new ScrollOwnership();
    ownership.acquire("jump");

    ownership.release("restore");

    expect(ownership.ownedBy("jump")).toBe(true);

    ownership.release("jump");

    expect(ownership.state).toEqual({ kind: "userIdle" });
  });

  test("settle transitions userScrolling to userIdle and records slack for followEnd", () => {
    const ownership = new ScrollOwnership();
    ownership.userEvent({ input: "keys" });

    expect(ownership.acquire("followEnd")).toBe(false);

    ownership.settle({ withinEndSlack: false });

    expect(ownership.state).toEqual({ kind: "userIdle" });
    expect(ownership.acquire("followEnd")).toBe(false);

    ownership.userEvent({ input: "keys" });
    ownership.settle({ withinEndSlack: true });

    expect(ownership.acquire("followEnd")).toBe(true);
  });

  test("slack survives followEnd churn but clears on user events and other acquisitions", () => {
    const churned = new ScrollOwnership();
    churned.settle({ withinEndSlack: true });
    churned.acquire("followEnd");
    churned.release("followEnd");

    expect(churned.acquire("followEnd")).toBe(true);

    const scrolled = new ScrollOwnership();
    scrolled.settle({ withinEndSlack: true });
    scrolled.userEvent({ input: "wheel" });
    scrolled.settle({ withinEndSlack: false });

    expect(scrolled.acquire("followEnd")).toBe(false);

    const jumped = new ScrollOwnership();
    jumped.settle({ withinEndSlack: true });
    jumped.acquire("jump");
    jumped.release("jump");

    expect(jumped.acquire("followEnd")).toBe(false);
  });

  test("followEnd acquires from an unscrolled idle list through the live slack predicate", () => {
    const nearEnd = { value: true };
    const ownership = new ScrollOwnership({ isWithinEndSlack: () => nearEnd.value });

    expect(ownership.acquire("followEnd")).toBe(true);

    ownership.release("followEnd");
    nearEnd.value = false;

    expect(ownership.acquire("followEnd")).toBe(false);

    nearEnd.value = true;
    ownership.userEvent({ input: "wheel" });

    expect(ownership.acquire("followEnd")).toBe(false);
  });

  test("reset aborts the active owner and unlatches a stranded gesture", () => {
    const ownership = new ScrollOwnership();
    const aborted: string[] = [];
    ownership.acquire("jump", { abort: () => aborted.push("jump") });

    ownership.reset();

    expect(aborted).toEqual(["jump"]);
    expect(ownership.state).toEqual({ kind: "userIdle" });

    const stranded = new ScrollOwnership();
    stranded.userEvent({ input: "wheel" });
    stranded.reset();

    expect(stranded.acquire("jump")).toBe(true);
  });

  test("freezeTotal is latched only during a track drag", () => {
    const ownership = new ScrollOwnership();

    expect(ownership.freezeTotal).toBe(false);

    ownership.userEvent({ input: "trackDrag" });

    expect(ownership.freezeTotal).toBe(true);

    ownership.settle({ withinEndSlack: false });

    expect(ownership.freezeTotal).toBe(false);
  });
});

describe("createWritePaths", () => {
  function createPaths() {
    const writes: number[] = [];
    const flushes: GateFlushContext[] = [];
    const frames: Array<() => void> = [];
    const ownership = new ScrollOwnership();
    const gate = new GestureGate((context) => flushes.push(context));
    const budget = new CorrectionBudget({
      write: (delta) => writes.push(delta),
      schedule: (run) => frames.push(run),
    });
    const paths = createWritePaths({ ownership, gate, budget });
    return { ...paths, ownership, gate, writes, flushes, frames };
  }

  test("intent writes require current ownership", () => {
    const { intentWrite, ownership } = createPaths();
    const ran: string[] = [];

    expect(intentWrite("jump", () => ran.push("denied"))).toBe(false);
    expect(ran).toEqual([]);

    ownership.acquire("jump");

    expect(intentWrite("restore", () => ran.push("wrongOwner"))).toBe(false);
    expect(intentWrite("jump", () => ran.push("granted"))).toBe(true);
    expect(ran).toEqual(["granted"]);
  });

  test("invariant writes bypass ownership through the budget when ungated and queue when gated", () => {
    const { invariantWrite, ownership, gate, writes, flushes, frames } = createPaths();
    ownership.acquire("permalink");
    invariantWrite("measure", 12);

    expect(frames.length).toBe(1);

    frames[0]?.();

    expect(writes).toEqual([12]);

    gate.hold();
    invariantWrite("prepend", 30);

    expect(frames.length).toBe(1);
    expect(gate.pendingReasons).toEqual(["prepend"]);

    gate.release();

    expect(flushes).toEqual([{ reasons: ["prepend"], totalDelta: 30 }]);
    expect(writes).toEqual([12]);
  });
});
