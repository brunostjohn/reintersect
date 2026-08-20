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

const row = (id: string): Row => ({ id });

beforeEach(() => {
  installResizeObserver();
  document.body.innerHTML = "";
});

const mount = (initialAnchor?: "start" | "end", overscan: () => number | undefined = () => 3) => {
  const scroller = createScroller();
  const state = $state({ pinnedIndex: null as number | null, tail: [] as readonly Row[] });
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
      rows: new CompositeRows<Row>({ run, keyOf: (r) => r.id, tailRows: () => state.tail }),
      viewport,
      getScrollElement: () => scroller.element,
      itemSize: 40,
      overscan,
      initialAnchor,
      pinnedIndex: () => state.pinnedIndex,
      edgeInsets: () => ({
        top: run.length > 0 && !run.provenStart ? 40 : 0,
        bottom: run.length > 0 && !run.provenEnd ? 40 : 0,
      }),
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
    const { run, thunk, dispose } = mount(undefined, () => undefined);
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
    expect(thunk()?.getItemKey?.(1)).toBe("u");
    dispose();
  });

  test("renders a tail-only list before the run has any rows", () => {
    const { state, thunk, dispose } = mount("end");

    expect(thunk()).toBeNull();

    state.tail = [row("t")];
    flushSync();

    expect(thunk()?.count).toBe(1);
    expect(thunk()?.getItemKey?.(0)).toBe("t");
    dispose();
  });

  test("injects a pinned index into the extracted range only while one is held", () => {
    const { run, state, thunk, dispose } = mount();
    run.seed(
      Array.from({ length: 40 }, (_, index) => row(`p${index}`)),
      "start",
    );
    flushSync();

    expect(thunk()?.rangeExtractor).toBeUndefined();

    state.pinnedIndex = 30;
    flushSync();
    const extractor = thunk()?.rangeExtractor;
    expect(typeof extractor).toBe("function");
    if (typeof extractor === "function") {
      const range = { startIndex: 2, endIndex: 6, overscan: 1, count: 40 };
      expect(extractor(range)).toEqual([1, 2, 3, 4, 5, 6, 7, 30]);

      const containing = { startIndex: 28, endIndex: 32, overscan: 1, count: 40 };
      expect(extractor(containing)).toEqual([27, 28, 29, 30, 31, 32, 33]);
    }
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
      const ended = mount("end");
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

  test("emits an initial offset only for end-anchored lists and never core end anchoring", () => {
    const plain = mount();
    plain.run.seed([row("a")], "start");
    flushSync();

    expect(plain.thunk()?.anchorTo).toBeUndefined();
    expect(plain.thunk()?.initialOffset).toBeUndefined();
    plain.dispose();

    const ended = mount("end");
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
});
