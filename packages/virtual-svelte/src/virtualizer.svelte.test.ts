import { flushSync } from "svelte";
import { describe, expect, test } from "vitest";
import { baseOptions, createDom, createRow, mountAdapter } from "#__test__/harness.svelte";

describe("RunesVirtualizer", () => {
  test("defers construction until viable, latches initialOffset, and syncs scroll after the sizer commit", () => {
    const dom = createDom();
    let keys = $state<string[] | null>(null);
    const mounted = mountAdapter(dom, () => {
      const snapshot = keys;
      if (snapshot === null) return null;

      return {
        ...baseOptions(dom),
        count: snapshot.length,
        anchorTo: "end",
        initialOffset: () => snapshot.length * 20 - 400,
        getItemKey: (i) => snapshot[i] ?? i,
      };
    });

    expect(mounted.adapter.items).toEqual([]);
    expect(mounted.adapter.totalSize).toBe(0);
    expect(mounted.adapter.range).toBeNull();
    expect(dom.writes).toEqual([]);

    keys = Array.from({ length: 50 }, (_, i) => `r${i}`);
    flushSync();

    expect(mounted.adapter.range).toEqual({ startIndex: 30, endIndex: 49 });
    expect(dom.writes[0]).toEqual({ top: 600, applied: 600, sizerHeight: 1000 });

    // svelte-ignore state_referenced_locally
    keys = [...Array.from({ length: 10 }, (_, i) => `p${i}`), ...keys];
    flushSync();

    expect(dom.writes.at(-1)).toEqual({ top: 800, applied: 800, sizerHeight: 1200 });
    expect(dom.element.scrollTop).toBe(800);
    expect(mounted.adapter.items.some((item) => item.key === "r30" && item.start === 800)).toBe(
      true,
    );
    mounted.dispose();
  });

  test("takeSnapshot exposes measured items and forgetSize retracts them", () => {
    const dom = createDom();
    const mounted = mountAdapter(dom, () => baseOptions(dom));

    expect(mounted.adapter.takeSnapshot()).toEqual([]);

    const row = createRow(dom, 3, 44);
    mounted.adapter.measureElement(row.node);
    flushSync();

    expect(mounted.adapter.takeSnapshot()).toEqual([
      { key: 3, index: 3, start: 60, end: 104, size: 44, lane: 0 },
    ]);

    mounted.adapter.forgetSize(3);

    expect(mounted.adapter.takeSnapshot()).toEqual([]);
    mounted.dispose();
  });

  test("overrideSizeAdjustment installs LIFO hooks that suppressSizeAdjustments composes with", () => {
    const dom = createDom();
    const mounted = mountAdapter(dom, () => baseOptions(dom));

    const seen: Array<[number, number]> = [];
    const mountWrites = dom.writes.length;
    const restoreHook = mounted.adapter.overrideSizeAdjustment((item, delta) => {
      seen.push([item.index, delta]);
      return false;
    });
    const first = createRow(dom, 5, 32);
    mounted.adapter.measureElement(first.node);
    flushSync();

    expect(seen).toEqual([[5, 12]]);
    expect(dom.writes.length).toBe(mountWrites);

    const restoreSuppress = mounted.adapter.suppressSizeAdjustments();
    const second = createRow(dom, 6, 32);
    mounted.adapter.measureElement(second.node);
    flushSync();

    expect(seen).toEqual([[5, 12]]);

    restoreSuppress();
    const third = createRow(dom, 7, 32);
    mounted.adapter.measureElement(third.node);
    flushSync();

    expect(seen).toEqual([
      [5, 12],
      [7, 12],
    ]);
    restoreHook();
    mounted.dispose();
  });

  test("out-of-order hook release keeps the top survivor and then restores the default", () => {
    const dom = createDom();
    const mounted = mountAdapter(dom, () => baseOptions(dom));
    dom.userScroll(200);
    dom.deliverScroll();
    flushSync();

    const releaseSuppress = mounted.adapter.suppressSizeAdjustments();
    const releaseGate = mounted.adapter.overrideSizeAdjustment(() => true);
    releaseSuppress();

    const below = createRow(dom, 30, 32);
    mounted.adapter.measureElement(below.node);
    flushSync();

    expect(dom.writes.at(-1)?.top).toBe(212);

    releaseGate();
    const above = createRow(dom, 3, 32);
    mounted.adapter.measureElement(above.node);
    flushSync();

    expect(dom.writes.at(-1)?.top).toBe(224);
    mounted.dispose();
  });
});
