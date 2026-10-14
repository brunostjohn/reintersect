import type { Range } from "@reintersect/virtual-svelte";
import type { RowKey } from "./types";
import { defaultRangeExtractor } from "@reintersect/virtual-svelte";
import { flushSync } from "svelte";
import { beforeEach, describe, expect, test } from "vitest";
import { createScroller, installResizeObserver } from "#__test__/listHarness.svelte";
import { CompositeRows } from "./composite.svelte";
import { EffectiveViewport } from "./effectiveViewport.svelte";
import { RowRun } from "./run.svelte";
import { createOptionsThunk, DEFAULT_OVERSCAN } from "./virtualizerOptions.svelte";

interface Row {
  id: string;
}

interface MountOptions {
  initialAnchor?: "start" | "end";
  overscan?: () => number | undefined;
  estimateRowSize?: (row: Row) => number;
  compareRows?: (a: Row, b: Row) => number;
}

const row = (id: string): Row => ({ id });

const rowsOf = (count: number) => Array.from({ length: count }, (_, index) => row(`m${index}`));

beforeEach(() => {
  installResizeObserver();
  document.body.innerHTML = "";
});

const mount = ({
  initialAnchor,
  overscan = () => 3,
  estimateRowSize,
  compareRows,
}: MountOptions = {}) => {
  const scroller = createScroller();
  const state = $state({
    tail: [] as readonly Row[],
    pinned: undefined as ReadonlyArray<RowKey> | undefined,
  });
  const holder: {
    run: RowRun<Row> | null;
    thunk: ReturnType<typeof createOptionsThunk> | null;
  } = { run: null, thunk: null };
  const dispose = $effect.root(() => {
    const run = new RowRun<Row>({ keyOf: (r) => r.id });
    const viewport = new EffectiveViewport({
      getScrollElement: () => scroller.element,
      getListElement: () => null,
    });
    holder.run = run;
    holder.thunk = createOptionsThunk<Row>({
      rows: new CompositeRows<Row>({
        run,
        keyOf: (r) => r.id,
        tailRows: () => state.tail,
        compareRows,
      }),
      viewport,
      getScrollElement: () => scroller.element,
      itemSize: 40,
      estimateRowSize,
      overscan,
      initialAnchor,
      edgeInsets: () => ({
        top: run.length > 0 && !run.provenStart ? 40 : 0,
        bottom: run.length > 0 && !run.provenEnd ? 40 : 0,
      }),
      pinnedRowKeys: () => state.pinned,
    });
  });
  flushSync();
  return {
    run: holder.run as RowRun<Row>,
    state,
    thunk: holder.thunk as NonNullable<typeof holder.thunk>,
    dispose,
  };
};

describe("createOptionsThunk", () => {
  test("stays null until the run has rows", () => {
    const { run, thunk, dispose } = mount();

    expect(thunk()).toBeNull();

    run.seed([row("a")], "start");
    flushSync();

    expect(thunk()?.count).toBe(1);
    dispose();
  });

  test("falls back to the package overscan instead of the virtual-core default", () => {
    const { run, thunk, dispose } = mount({ overscan: () => undefined });
    run.seed([row("a")], "start");
    flushSync();

    expect(thunk()?.overscan).toBe(DEFAULT_OVERSCAN);
    dispose();
  });

  test("exposes stable keys, estimate identity, and memoized getItemKey per rows identity", () => {
    const { run, thunk, dispose } = mount();
    run.seed([row("a"), row("b")], "start");
    flushSync();

    const resolve = () => {
      const options = thunk();
      if (options === null) throw new Error("expected options");
      const { getItemKey, estimateSize } = options;
      if (getItemKey === undefined) throw new Error("expected getItemKey");
      return { options, getItemKey, estimateSize };
    };
    const first = resolve();
    const second = resolve();
    expect(first.getItemKey(0)).toBe("a");
    expect(first.getItemKey(1)).toBe("b");
    expect(first.getItemKey(5)).toBe("s:5");
    expect(first.getItemKey).toBe(second.getItemKey);
    expect(first.estimateSize).toBe(second.estimateSize);
    expect(first.estimateSize(0)).toBe(40);
    expect(first.options.overscan).toBe(3);

    run.append([row("c")]);
    flushSync();
    const third = resolve();

    expect(third.getItemKey).not.toBe(first.getItemKey);
    expect(third.options.count).toBe(3);
    expect(third.getItemKey(2)).toBe("c");
    dispose();
  });

  test("counts tail rows and keys them after the run", () => {
    const { run, state, thunk, dispose } = mount();
    run.seed([row("a")], "start");
    state.tail = [row("t")];
    flushSync();
    const options = thunk();

    expect(options?.count).toBe(2);
    expect(options?.getItemKey?.(1)).toBe("t");
    dispose();
  });

  test("holds getItemKey identity across tail content changes and busts it on tail key changes", () => {
    const { run, state, thunk, dispose } = mount();
    run.seed([row("a")], "start");
    state.tail = [row("t")];
    flushSync();
    const streaming = thunk()?.getItemKey;

    state.tail = [row("t")];
    flushSync();

    expect(thunk()?.getItemKey).toBe(streaming);
    expect(thunk()?.count).toBe(2);

    state.tail = [row("u")];
    flushSync();

    expect(thunk()?.getItemKey).not.toBe(streaming);
    expect(thunk()?.count).toBe(2);
    expect(thunk()?.getItemKey?.(1)).toBe("u");
    dispose();
  });

  test("renders a tail-only list before the run has any rows", () => {
    const { state, thunk, dispose } = mount({ initialAnchor: "end" });

    expect(thunk()).toBeNull();

    state.tail = [row("t")];
    flushSync();

    expect(thunk()?.count).toBe(1);
    expect(thunk()?.getItemKey?.(0)).toBe("t");
    dispose();
  });

  test("reserves edge padding while the matching edge is unproven", () => {
    const { run, thunk, dispose } = mount();
    run.seed([row("a"), row("b")], "start");
    flushSync();

    expect(thunk()?.paddingStart).toBe(0);
    expect(thunk()?.paddingEnd).toBe(40);

    run.proveEnd();
    flushSync();

    expect(thunk()?.paddingStart).toBe(0);
    expect(thunk()?.paddingEnd).toBe(0);
    dispose();
  });

  test("folds edge padding into the end-anchored initial offset estimate", () => {
    const seedEnded = () => {
      const ended = mount({ initialAnchor: "end" });
      ended.run.seed(
        Array.from({ length: 30 }, (_, index) => row(`m${index}`)),
        "end",
      );
      return ended;
    };
    const padded = seedEnded();
    const proven = seedEnded();
    proven.run.proveStart();
    flushSync();

    expect(padded.thunk()?.paddingStart).toBe(40);
    expect(proven.thunk()?.paddingStart).toBe(0);
    const paddedOffset = padded.thunk()?.initialOffset;
    const provenOffset = proven.thunk()?.initialOffset;
    if (typeof paddedOffset !== "function" || typeof provenOffset !== "function") {
      throw new Error("expected initialOffset thunks");
    }

    expect(paddedOffset() - provenOffset()).toBe(40);
    padded.dispose();
    proven.dispose();
  });

  test("estimates each row with estimateRowSize and keeps the estimator identity", () => {
    const { run, state, thunk, dispose } = mount({
      estimateRowSize: ({ id }) => (id.startsWith("head") ? 8 : 300),
    });
    run.seed([row("head"), row("body")], "start");
    state.tail = [row("live")];
    flushSync();
    const first = thunk();
    const estimateSize = first?.estimateSize;

    expect(estimateSize?.(0)).toBe(8);
    expect(estimateSize?.(1)).toBe(300);
    expect(estimateSize?.(2)).toBe(300);
    expect(estimateSize?.(3)).toBe(40);

    run.append([row("head2")]);
    flushSync();

    expect(thunk()?.estimateSize).toBe(estimateSize);
    expect(thunk()?.estimateSize(2)).toBe(8);
    dispose();
  });

  test("sums row estimates into the end-anchored initial offset", () => {
    const seedEnded = (estimateRowSize?: (row: Row) => number) => {
      const ended = mount({ initialAnchor: "end", estimateRowSize });
      ended.run.seed(rowsOf(30), "end");
      flushSync();
      return ended;
    };
    const flat = seedEnded();
    const estimated = seedEnded(() => 25);
    const flatOffset = flat.thunk()?.initialOffset;
    const estimatedOffset = estimated.thunk()?.initialOffset;
    if (typeof flatOffset !== "function" || typeof estimatedOffset !== "function") {
      throw new Error("expected initialOffset thunks");
    }

    expect(flatOffset() - estimatedOffset()).toBe(30 * (40 - 25));
    flat.dispose();
    estimated.dispose();
  });

  test("keys a sorted tail row at its merged position", () => {
    const { run, state, thunk, dispose } = mount({
      compareRows: (a, b) => a.id.localeCompare(b.id),
    });
    run.seed([row("a"), row("c")], "start");
    state.tail = [row("b")];
    flushSync();
    const getItemKey = thunk()?.getItemKey;

    expect([0, 1, 2].map((index) => getItemKey?.(index))).toEqual(["a", "b", "c"]);
    dispose();
  });

  test("emits an initial offset only for end-anchored lists and never core end anchoring", () => {
    const plain = mount();
    plain.run.seed([row("a")], "start");
    flushSync();

    expect(plain.thunk()?.anchorTo).toBeUndefined();
    expect(plain.thunk()?.initialOffset).toBeUndefined();
    plain.dispose();

    const ended = mount({ initialAnchor: "end" });
    ended.run.seed(
      Array.from({ length: 30 }, (_, index) => row(`m${index}`)),
      "end",
    );
    flushSync();
    const options = ended.thunk();

    expect(options?.anchorTo).toBeUndefined();
    expect(options?.followOnAppend).toBeUndefined();
    expect(options?.scrollEndThreshold).toBeUndefined();
    const initialOffset = options?.initialOffset;
    expect(typeof initialOffset).toBe("function");
    if (typeof initialOffset === "function") {
      expect(initialOffset()).toBeGreaterThan(0);
    }
    ended.dispose();
  });

  test("leaves the default range extractor in place until a pinned key is loaded", () => {
    const { run, state, thunk, dispose } = mount();
    run.seed(rowsOf(20), "start");
    flushSync();

    expect(thunk()).not.toHaveProperty("rangeExtractor");

    state.pinned = [];
    flushSync();

    expect(thunk()).not.toHaveProperty("rangeExtractor");

    state.pinned = ["missing"];
    flushSync();

    expect(thunk()).not.toHaveProperty("rangeExtractor");
    dispose();
  });

  test("merges loaded pinned rows into the default range in index order", () => {
    const { run, state, thunk, dispose } = mount();
    run.seed(rowsOf(100), "start");
    state.pinned = ["m80", "missing", "m2", "m42", "m80"];
    flushSync();
    const rangeExtractor = thunk()?.rangeExtractor;
    if (rangeExtractor === undefined) throw new Error("expected a pinned range extractor");
    const away: Range = { startIndex: 40, endIndex: 45, overscan: 3, count: 100 };
    const covering: Range = { startIndex: 0, endIndex: 90, overscan: 3, count: 100 };

    expect(rangeExtractor(away)).toEqual([2, ...defaultRangeExtractor(away), 80]);
    expect(rangeExtractor(covering)).toEqual(defaultRangeExtractor(covering));
    dispose();
  });

  test("pins a tail row by its key", () => {
    const { run, state, thunk, dispose } = mount();
    run.seed(rowsOf(10), "start");
    state.tail = [row("t")];
    state.pinned = ["t"];
    flushSync();

    expect(
      thunk()?.rangeExtractor?.({ startIndex: 0, endIndex: 2, overscan: 0, count: 11 }),
    ).toEqual([0, 1, 2, 10]);
    dispose();
  });

  test("holds the pinned extractor identity until a pinned row changes index", () => {
    const { run, state, thunk, dispose } = mount();
    run.seed(rowsOf(20), "start");
    state.pinned = ["m10"];
    flushSync();
    const first = thunk()?.rangeExtractor;

    run.append([row("x")]);
    flushSync();

    expect(thunk()?.rangeExtractor).toBe(first);

    run.prepend([row("p")]);
    flushSync();
    const moved = thunk()?.rangeExtractor;

    expect(moved).not.toBe(first);
    expect(moved?.({ startIndex: 0, endIndex: 2, overscan: 0, count: 22 })).toEqual([0, 1, 2, 11]);

    state.pinned = undefined;
    flushSync();

    expect(thunk()).not.toHaveProperty("rangeExtractor");
    dispose();
  });
});
