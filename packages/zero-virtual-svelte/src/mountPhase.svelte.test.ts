import type { VirtualRow } from "@reintersect/zero-virtual/core";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { MountPhase } from "./mountPhase.svelte";

const frames: FrameRequestCallback[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  frames.length = 0;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frames.push(callback);
    return frames.length;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const runFrame = () => {
  const callbacks = frames.splice(0);
  for (const callback of callbacks) callback(0);
  vi.runAllTimers();
  flushSync();
};

const itemsSpan = (from: number, to: number): VirtualRow<unknown>[] =>
  Array.from({ length: to - from + 1 }, (_, offset) => ({
    index: from + offset,
    key: `k${from + offset}`,
    row: {},
  }));

describe("MountPhase", () => {
  test("rebases the promotion range when the window teleports to a disjoint span", () => {
    let items = $state.raw(itemsSpan(0, 40));
    const holder: { phase?: MountPhase } = {};
    const cleanup = $effect.root(() => {
      holder.phase = new MountPhase({
        items: () => items,
        estimateSize: () => () => 40,
        spaceBefore: () => 0,
        targetOffset: () => 0,
        viewportHeight: () => 400,
      });
    });
    flushSync();
    const { phase } = holder;
    if (!phase) throw new Error("Expected a mount phase");

    expect(phase.mounted(0)).toBe(true);
    expect(phase.mounted(40)).toBe(false);

    items = itemsSpan(500, 540);
    flushSync();
    runFrame();

    expect(phase.mounted(500)).toBe(true);

    cleanup();
  });

  test("keeps creeping when the window merely slides", () => {
    let items = $state.raw(itemsSpan(0, 40));
    const holder: { phase?: MountPhase } = {};
    const cleanup = $effect.root(() => {
      holder.phase = new MountPhase({
        items: () => items,
        estimateSize: () => () => 40,
        spaceBefore: () => 0,
        targetOffset: () => 0,
        viewportHeight: () => 400,
      });
    });
    flushSync();
    const { phase } = holder;
    if (!phase) throw new Error("Expected a mount phase");

    items = itemsSpan(10, 50);
    flushSync();
    runFrame();

    expect(phase.mounted(10)).toBe(true);
    expect(phase.mounted(41)).toBe(true);
    expect(phase.mounted(42)).toBe(false);

    cleanup();
  });
});
