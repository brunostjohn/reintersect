import { flushSync } from "svelte";
import { describe, expect, test } from "vitest";
import {
  baseOptions,
  createDom,
  createRow,
  fireResize,
  mountAdapter,
  type TestOptions,
} from "#__test__/harness.svelte";
import { measureRow } from "./measureRow.attachment";
import { RunesVirtualizer } from "./virtualizer.svelte";

const ANCHOR_INDEX = 30;

const settlingOptions = (dom: ReturnType<typeof createDom>): TestOptions => ({
  ...baseOptions(dom),
  initialOffset: 600,
  stationaryReader: true,
});

describe("clamp debt", () => {
  test("a clamped above-fold growth is repaid once the sizer commits, in the same stack", () => {
    const dom = createDom();
    const options = settlingOptions(dom);
    const mounted = mountAdapter(dom, () => options);
    const anchorOffset = () => {
      const anchor = mounted.adapter.items.find((item) => item.index === ANCHOR_INDEX);
      if (anchor === undefined) throw new Error("anchor row not rendered");

      return anchor.start - dom.element.scrollTop;
    };

    const row = createRow(dom, 10, 20);
    mounted.adapter.measureElement(row.node);
    flushSync();

    expect(dom.element.scrollTop).toBe(600);

    const anchorBefore = anchorOffset();
    const writesBefore = dom.writes.length;
    row.size.height = 1300;
    fireResize(row.node, 1300);

    expect(dom.writes.slice(writesBefore)).toEqual([
      { top: 1880, applied: 600, sizerHeight: 1000 },
      { top: 1880, applied: 1880, sizerHeight: 2280 },
    ]);
    expect(dom.element.scrollTop).toBe(1880);
    expect(anchorOffset()).toBe(anchorBefore);

    const kinds: string[] = [];
    mounted.adapter.ledger.subscribe((kind) => kinds.push(kind));
    dom.deliverScroll(true);
    flushSync();

    expect(kinds).toEqual(["programmatic"]);
    expect(mounted.adapter.isScrolling).toBe(false);
    expect(mounted.adapter.scrollDirection).toBeNull();
    expect(mounted.adapter.scrollOffset).toBe(1880);

    const writesAfterEcho = dom.writes.length;
    dom.deliverScroll(true);
    flushSync();

    expect(dom.writes.length).toBe(writesAfterEcho);
    mounted.dispose();
  });

  test("a guarded first measure inside a flush is repaid by the same flush", () => {
    const dom = createDom();
    const options = settlingOptions(dom);
    const mounted = mountAdapter(dom, () => options);

    const row = createRow(dom, 10, 1300);
    const writesBefore = dom.writes.length;
    const detachRow = $effect.root(() => {
      $effect(() => measureRow(mounted.adapter, () => 10)(row.node));
    });
    flushSync();

    expect(dom.writes.slice(writesBefore)).toEqual([
      { top: 1880, applied: 600, sizerHeight: 1000 },
      { top: 1880, applied: 1880, sizerHeight: 2280 },
    ]);
    expect(dom.element.scrollTop).toBe(1880);

    detachRow();
    mounted.dispose();
  });

  test("a shrink above the fold never records debt", () => {
    const dom = createDom();
    const options = settlingOptions(dom);
    const mounted = mountAdapter(dom, () => options);

    const row = createRow(dom, 10, 20);
    mounted.adapter.measureElement(row.node);
    flushSync();

    const writesBefore = dom.writes.length;
    row.size.height = 5;
    fireResize(row.node, 5);

    expect(dom.writes.slice(writesBefore)).toEqual([{ top: 585, applied: 585, sizerHeight: 1000 }]);
    expect(dom.element.scrollTop).toBe(585);
    mounted.dispose();
  });

  test("a sizer that stays short settles as far as it can, once, and stays programmatic", () => {
    const dom = createDom();
    const options = settlingOptions(dom);
    const state = { adapter: null as RunesVirtualizer<Element, Element> | null };
    const dispose = $effect.root(() => {
      const adapter = new RunesVirtualizer(() => options);
      state.adapter = adapter;
      $effect.pre(() => {
        dom.sizer.style.height = `${Math.min(adapter.totalSize, 1500)}px`;
      });
    });
    flushSync();

    const { adapter } = state;
    if (adapter === null) throw new Error("adapter not constructed");

    const row = createRow(dom, 10, 20);
    adapter.measureElement(row.node);
    flushSync();

    const writesBefore = dom.writes.length;
    row.size.height = 1300;
    fireResize(row.node, 1300);

    expect(dom.writes.slice(writesBefore)).toEqual([
      { top: 1880, applied: 600, sizerHeight: 1000 },
      { top: 1880, applied: 1100, sizerHeight: 1500 },
    ]);

    const kinds: string[] = [];
    adapter.ledger.subscribe((kind) => kinds.push(kind));
    dom.deliverScroll(true);
    flushSync();

    expect(kinds).toEqual(["programmatic"]);
    expect(adapter.isScrolling).toBe(false);
    expect(dom.writes.length).toBe(writesBefore + 2);
    dispose();
  });

  test("a re-measure entirely above the fold is compensated even while scrolling backward", () => {
    const dom = createDom();
    const options = settlingOptions(dom);
    const mounted = mountAdapter(dom, () => options);
    dom.deliverScroll();

    dom.userScroll(500);
    flushSync();

    const row = createRow(dom, 10, 60);
    mounted.adapter.measureElement(row.node);
    flushSync();
    fireResize(row.node, 60);
    dom.deliverScroll(true);
    flushSync();

    expect(mounted.adapter.scrollDirection).toBe("backward");

    const writesBefore = dom.writes.length;
    const offsetBefore = dom.element.scrollTop;
    row.size.height = 80;
    fireResize(row.node, 80);

    expect(dom.writes.slice(writesBefore)).toEqual([
      { top: offsetBefore + 20, applied: offsetBefore + 20, sizerHeight: 1040 },
    ]);
    mounted.dispose();
  });

  test("without the option the clamped write stands, exactly as before", () => {
    const dom = createDom();
    const options: TestOptions = { ...baseOptions(dom), initialOffset: 600 };
    const mounted = mountAdapter(dom, () => options);

    const row = createRow(dom, 10, 20);
    mounted.adapter.measureElement(row.node);
    flushSync();

    const writesBefore = dom.writes.length;
    row.size.height = 1300;
    fireResize(row.node, 1300);

    expect(dom.writes.slice(writesBefore)).toEqual([
      { top: 1880, applied: 600, sizerHeight: 1000 },
    ]);
    expect(dom.element.scrollTop).toBe(600);
    mounted.dispose();
  });
});
