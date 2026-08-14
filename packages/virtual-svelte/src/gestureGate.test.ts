import { describe, expect, test } from "vitest";
import { GestureGate } from "./gestureGate";

describe("GestureGate", () => {
  test("applies immediately while released and never flushes", () => {
    const flushes: unknown[] = [];
    const gate = new GestureGate((context) => flushes.push(context));
    const applied: number[] = [];
    gate.submit("measure", 9, (delta) => applied.push(delta));

    expect(applied).toEqual([9]);

    gate.release();

    expect(flushes).toEqual([]);
  });

  test("queues while held and collapses to one flush with reasons and total", () => {
    const flushes: unknown[] = [];
    const gate = new GestureGate((context) => flushes.push(context));
    const applied: number[] = [];
    gate.hold();
    gate.submit("prepend", 40, (delta) => applied.push(delta));
    gate.submit("measure", -7, (delta) => applied.push(delta));

    expect(applied).toEqual([]);
    expect(gate.held).toBe(true);
    expect(gate.pendingReasons).toEqual(["prepend", "measure"]);

    gate.release();

    expect(flushes).toEqual([{ reasons: ["prepend", "measure"], totalDelta: 33 }]);
    expect(gate.held).toBe(false);
    expect(gate.pendingReasons).toEqual([]);
  });

  test("capture queues only while held and reports whether it took the delta", () => {
    const flushes: unknown[] = [];
    const gate = new GestureGate((context) => flushes.push(context));

    expect(gate.capture("coreAdjustment", 12)).toBe(false);
    expect(gate.pendingReasons).toEqual([]);

    gate.hold();

    expect(gate.capture("coreAdjustment", 12)).toBe(true);

    gate.release();

    expect(flushes).toEqual([{ reasons: ["coreAdjustment"], totalDelta: 12 }]);
  });

  test("an empty release does not flush and discard drops the queue", () => {
    const flushes: unknown[] = [];
    const gate = new GestureGate((context) => flushes.push(context));
    gate.hold();
    gate.release();

    expect(flushes).toEqual([]);

    gate.hold();
    gate.submit("prepend", 25, () => {});
    gate.discard();

    expect(flushes).toEqual([]);
    expect(gate.held).toBe(false);

    const applied: number[] = [];
    gate.submit("measure", 4, (delta) => applied.push(delta));

    expect(applied).toEqual([4]);
  });
});
