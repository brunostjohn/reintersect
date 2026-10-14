import type { VirtualItem } from "@tanstack/virtual-core";
import { flushSync } from "svelte";
import { describe, expect, test } from "vitest";
import {
  baseOptions,
  createDom,
  createRow,
  fireResize,
  mountAdapter,
} from "#__test__/harness.svelte";
import { withPrependAnchor } from "./prependAnchor";

const heightOf = (key: string) =>
  key.startsWith("base")
    ? 20 + (Number(key.slice(4)) % 7) * 4
    : 18 + (Number(key.slice(1)) % 5) * 9;

function mountKeyedList(dom: ReturnType<typeof createDom>, getKeys: () => string[]) {
  return mountAdapter(dom, () => {
    const snapshot = getKeys();
    return {
      ...baseOptions(dom),
      count: snapshot.length,
      initialOffset: 600,
      estimateSize: (index: number) => heightOf(snapshot[index] ?? "base0"),
      getItemKey: (index: number) => snapshot[index] ?? index,
    };
  });
}

const expectedAnchor = (items: readonly VirtualItem[], offset: number) => {
  const item = items.find((candidate) => candidate.end > offset);
  if (item === undefined) throw new Error("no anchor candidate");

  return { key: item.key, delta: offset - item.start };
};

describe("prependAnchor", () => {
  test("ten varied-height prepends hold the anchored row within 1px with one write each", () => {
    const dom = createDom();
    let keys = $state(Array.from({ length: 60 }, (_, index) => `base${index}`));
    const mounted = mountKeyedList(dom, () => keys);
    dom.deliverScroll();

    for (const round of Array.from({ length: 10 }, (_, index) => index)) {
      const fresh = [`p${round * 3}`, `p${round * 3 + 1}`, `p${round * 3 + 2}`];
      const anchor = expectedAnchor(mounted.adapter.items, dom.element.scrollTop);
      const writesBefore = dom.writes.length;
      withPrependAnchor({
        virtualizer: mounted.adapter,
        ledger: mounted.adapter.ledger,
        mutate: () => {
          keys = [...fresh, ...keys];
          flushSync();
        },
      });

      expect(dom.writes.length).toBe(writesBefore + 1);

      dom.deliverScroll(true);
      flushSync();

      expect(dom.writes.length).toBe(writesBefore + 1);
      expect(mounted.adapter.isScrolling).toBe(false);
      expect(mounted.adapter.scrollDirection).toBeNull();

      const restored = mounted.adapter.items.find((item) => item.key === anchor.key);
      if (restored === undefined) throw new Error("anchored row left the range");

      expect(Math.abs(restored.start + anchor.delta - dom.element.scrollTop)).toBeLessThanOrEqual(
        1,
      );
    }
    mounted.dispose();
  });

  test("a prepend during an active gesture keeps isScrolling and direction latched", () => {
    const dom = createDom();
    let keys = $state(Array.from({ length: 60 }, (_, index) => `base${index}`));
    const mounted = mountKeyedList(dom, () => keys);
    dom.deliverScroll();

    dom.userScroll(700);
    flushSync();

    expect(mounted.adapter.isScrolling).toBe(true);
    expect(mounted.adapter.scrollDirection).toBe("forward");

    const writesBefore = dom.writes.length;
    withPrependAnchor({
      virtualizer: mounted.adapter,
      ledger: mounted.adapter.ledger,
      mutate: () => {
        keys = ["p0", "p1", "p2", ...keys];
        flushSync();
      },
    });

    expect(dom.writes.length).toBe(writesBefore + 1);

    dom.deliverScroll(true);
    flushSync();

    expect(mounted.adapter.isScrolling).toBe(true);
    expect(mounted.adapter.scrollDirection).toBe("forward");

    dom.deliverScroll(false);
    flushSync();

    expect(mounted.adapter.isScrolling).toBe(false);
    expect(mounted.adapter.scrollDirection).toBeNull();
    mounted.dispose();
  });

  test("a first-measure inside the suppression window never compensates and keeps the anchor", () => {
    const dom = createDom();
    let keys = $state(Array.from({ length: 60 }, (_, index) => `base${index}`));
    const mounted = mountKeyedList(dom, () => keys);
    dom.deliverScroll();

    const anchor = expectedAnchor(mounted.adapter.items, dom.element.scrollTop);
    const writesBefore = dom.writes.length;
    withPrependAnchor({
      virtualizer: mounted.adapter,
      ledger: mounted.adapter.ledger,
      mutate: () => {
        keys = ["p0", "p1", "p2", ...keys];
        flushSync();

        const row = createRow(dom, 1, 45);
        mounted.adapter.measureElement(row.node);
        flushSync();

        expect(dom.writes.length).toBe(writesBefore);
      },
    });

    expect(dom.writes.length).toBe(writesBefore + 1);

    dom.deliverScroll(true);
    flushSync();

    expect(dom.writes.length).toBe(writesBefore + 1);

    const restored = mounted.adapter.items.find((item) => item.key === anchor.key);
    if (restored === undefined) throw new Error("anchored row left the range");

    expect(Math.abs(restored.start + anchor.delta - dom.element.scrollTop)).toBeLessThanOrEqual(1);
    mounted.dispose();
  });

  test("a restore under an installed capture hold queues its delta instead of writing", () => {
    const dom = createDom();
    let keys = $state(Array.from({ length: 60 }, (_, index) => `base${index}`));
    const mounted = mountKeyedList(dom, () => keys);
    dom.deliverScroll();

    const captured: number[] = [];
    const uninstall = mounted.adapter.ledger.installCapture((delta) => {
      captured.push(delta);
      return true;
    });
    const writesBefore = dom.writes.length;
    withPrependAnchor({
      virtualizer: mounted.adapter,
      ledger: mounted.adapter.ledger,
      mutate: () => {
        keys = ["p0", "p1", "p2", ...keys];
        flushSync();
      },
    });

    expect(dom.writes.length).toBe(writesBefore);
    expect(captured).toEqual([81]);

    uninstall();
    mounted.dispose();
  });

  test("falls back to the next visible candidate when the first anchor row is removed", () => {
    const dom = createDom();
    let keys = $state(Array.from({ length: 60 }, (_, index) => `base${index}`));
    const mounted = mountKeyedList(dom, () => keys);
    dom.deliverScroll();

    const offset = dom.element.scrollTop;
    const [first, fallback] = mounted.adapter.items.filter((item) => item.end > offset);
    const removed = first?.key;
    if (removed === undefined || fallback === undefined) throw new Error("need two candidates");

    const fallbackDelta = offset - fallback.start;
    const writesBefore = dom.writes.length;
    withPrependAnchor({
      virtualizer: mounted.adapter,
      ledger: mounted.adapter.ledger,
      mutate: () => {
        keys = ["p0", "p1", ...keys.filter((key) => key !== removed)];
        flushSync();
      },
    });

    expect(dom.writes.length).toBe(writesBefore + 1);

    const restored = mounted.adapter.items.find((item) => item.key === fallback.key);
    if (restored === undefined) throw new Error("fallback anchor left the range");

    expect(Math.abs(restored.start + fallbackDelta - dom.element.scrollTop)).toBeLessThanOrEqual(1);
    mounted.dispose();
  });

  test("bails without writing when the anchor key vanished, releasing suppression", () => {
    const dom = createDom();
    let keys = $state(Array.from({ length: 50 }, (_, index) => `k${index}`));
    const mounted = mountAdapter(dom, () => {
      const snapshot = keys;
      return {
        ...baseOptions(dom),
        count: snapshot.length,
        initialOffset: 600,
        getItemKey: (index: number) => snapshot[index] ?? index,
      };
    });
    dom.deliverScroll();

    const writesBefore = dom.writes.length;
    withPrependAnchor({
      virtualizer: mounted.adapter,
      ledger: mounted.adapter.ledger,
      mutate: () => {
        keys = Array.from({ length: 50 }, (_, index) => `z${index}`);
        flushSync();
      },
    });

    expect(dom.writes.length).toBe(writesBefore);

    const row = createRow(dom, 20, 20);
    mounted.adapter.measureElement(row.node);
    flushSync();

    row.size.height = 52;
    fireResize(row.node, 52);

    expect(dom.writes.length).toBe(writesBefore + 1);
    expect(dom.writes.at(-1)?.top).toBe(632);
    mounted.dispose();
  });

  test("chained prepends taller than the viewport never render the stale offset's window", () => {
    const dom = createDom();
    let keys = $state(Array.from({ length: 60 }, (_, index) => `base${index}`));
    const mounted = mountKeyedList(dom, () => keys);
    dom.deliverScroll();

    const top = dom.element.scrollTop;
    const visible = mounted.adapter.items
      .filter((item) => item.end > top && item.start < top + 400)
      .map((item) => item.key);
    const rendered: VirtualItem["key"][][] = [];
    const stopWatching = $effect.root(() => {
      $effect(() => {
        rendered.push(mounted.adapter.items.map((item) => item.key));
      });
    });
    flushSync();
    rendered.length = 0;

    for (const round of [0, 1]) {
      const fresh = Array.from({ length: 50 }, (_, index) => `p${round * 50 + index}`);
      withPrependAnchor({
        virtualizer: mounted.adapter,
        ledger: mounted.adapter.ledger,
        mutate: () => {
          keys = [...fresh, ...keys];
          flushSync();
        },
      });

      expect(mounted.adapter.scrollOffset).toBe(dom.element.scrollTop);
    }

    expect(rendered.length).toBeGreaterThan(0);
    for (const window of rendered) expect(window).toEqual(expect.arrayContaining(visible));

    stopWatching();
    mounted.dispose();
  });

  test("skips the write entirely when the resolved delta is zero", () => {
    const dom = createDom();
    const keys = Array.from({ length: 50 }, (_, index) => `k${index}`);
    const mounted = mountKeyedList(dom, () => keys);
    dom.deliverScroll();

    const writesBefore = dom.writes.length;
    withPrependAnchor({
      virtualizer: mounted.adapter,
      ledger: mounted.adapter.ledger,
      mutate: () => flushSync(),
    });

    expect(dom.writes.length).toBe(writesBefore);
    mounted.dispose();
  });
});
