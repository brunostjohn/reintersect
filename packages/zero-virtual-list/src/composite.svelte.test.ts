import { flushSync } from "svelte";
import { describe, expect, it } from "vitest";
import { CompositeRows } from "./composite.svelte";
import { RowRun } from "./run.svelte";

interface Row {
  id: string;
  body: string;
}

interface MountOptions {
  compareRows?: (a: Row, b: Row) => number;
  isRetired?: (row: Row) => boolean;
  hidden?: ReadonlySet<string>;
}

const row = (id: string, body = ""): Row => ({ id, body });

const byId = (a: Row, b: Row) => a.id.localeCompare(b.id);

const mount = (initialTail: readonly Row[] = [], { hidden, ...options }: MountOptions = {}) => {
  const state = $state({ tail: initialTail, hidden: hidden ?? new Set<string>() });
  const holder: { run: RowRun<Row> | null; composite: CompositeRows<Row> | null } = {
    run: null,
    composite: null,
  };
  const dispose = $effect.root(() => {
    const run = new RowRun<Row>({ keyOf: (r) => r.id });
    holder.run = run;
    holder.composite = new CompositeRows<Row>({
      run,
      keyOf: (r) => r.id,
      tailRows: () => state.tail,
      hiddenKeys: () => state.hidden,
      ...options,
    });
  });
  flushSync();

  return {
    run: holder.run as RowRun<Row>,
    composite: holder.composite as CompositeRows<Row>,
    state,
    dispose,
  };
};

describe("CompositeRows", () => {
  it("is a passthrough to the run while the tail is empty", () => {
    const { run, composite, dispose } = mount();
    run.seed([row("a"), row("b")], "end");
    flushSync();

    expect(composite.length).toBe(2);
    expect(composite.at(0)).toBe(run.rows[0]);
    expect(composite.at(1)).toBe(run.rows[1]);
    expect(composite.at(2)).toBeUndefined();
    expect(composite.keyAt(1)).toBe("b");
    expect(composite.indexOfKey("b")).toBe(1);
    expect(composite.indexOfKey("zzz")).toBeUndefined();
    expect(composite.isTailIndex(1)).toBe(false);
    expect(composite.tailSignature).toBe("");
    dispose();
  });

  it("addresses tail rows after the run without materializing a joined array", () => {
    const { run, composite, dispose } = mount([row("y"), row("z")]);
    run.seed([row("a"), row("b")], "end");
    flushSync();

    expect(composite.length).toBe(4);
    expect(composite.at(2)?.id).toBe("y");
    expect(composite.at(3)?.id).toBe("z");
    expect(composite.keyAt(3)).toBe("z");
    expect(composite.indexOfKey("y")).toBe(2);
    expect(composite.indexOfKey("z")).toBe(3);
    expect(composite.isTailIndex(1)).toBe(false);
    expect(composite.isTailIndex(2)).toBe(true);
    expect(composite.runRows).toBe(run.rows);
    dispose();
  });

  it("drops a tail row once the run carries its key, so handover is a no-op", () => {
    const { run, composite, state, dispose } = mount([row("b", "streaming")]);
    run.seed([row("a")], "end");
    flushSync();

    expect(composite.length).toBe(2);
    expect(composite.at(1)?.body).toBe("streaming");
    expect(composite.indexOfKey("b")).toBe(1);

    run.append([row("b", "persisted")]);
    flushSync();

    expect(composite.length).toBe(2);
    expect(composite.at(1)?.body).toBe("persisted");
    expect(composite.indexOfKey("b")).toBe(1);
    expect(state.tail).toHaveLength(1);
    dispose();
  });

  it("holds a departing tail row until the run carries its key", () => {
    const { run, composite, state, dispose } = mount([row("u", "sent"), row("g", "generating")]);
    run.seed([row("a")], "end");
    flushSync();

    expect(composite.length).toBe(3);

    state.tail = [];
    flushSync();

    expect(composite.length).toBe(3);
    expect(composite.at(1)?.body).toBe("sent");
    expect(composite.at(2)?.body).toBe("generating");
    expect(composite.indexOfKey("u")).toBe(1);
    expect(composite.indexOfKey("g")).toBe(2);

    run.append([row("u", "persisted"), row("g", "persisted")]);
    flushSync();

    expect(composite.length).toBe(3);
    expect(composite.tail).toHaveLength(0);
    expect(composite.at(1)?.body).toBe("persisted");
    expect(composite.indexOfKey("g")).toBe(2);
    dispose();
  });

  it("holds each departing tail row through a staggered handover", () => {
    const { run, composite, state, dispose } = mount([row("u", "sent"), row("g", "generating")]);
    run.seed([row("a")], "end");
    flushSync();

    expect(composite.length).toBe(3);

    state.tail = [row("g", "generating")];
    flushSync();

    expect(composite.length).toBe(3);
    expect(composite.indexOfKey("u")).toBe(1);
    expect(composite.indexOfKey("g")).toBe(2);

    run.append([row("u", "persisted")]);
    flushSync();

    expect(composite.length).toBe(3);
    expect(composite.indexOfKey("u")).toBe(1);
    expect(composite.indexOfKey("g")).toBe(2);
    expect(composite.at(2)?.body).toBe("generating");

    state.tail = [];
    run.append([row("g", "persisted")]);
    flushSync();

    expect(composite.length).toBe(3);
    expect(composite.tail).toHaveLength(0);
    expect(composite.at(2)?.body).toBe("persisted");
    dispose();
  });

  it("holds a departing tail row while a new live row arrives, until the run carries it", () => {
    const { run, composite, state, dispose } = mount([row("z", "part")], {
      isRetired: () => false,
    });
    run.seed([row("a")], "end");
    flushSync();

    expect(composite.tailSignature).toBe("z");

    state.tail = [row("w", "next segment")];
    flushSync();

    expect(composite.tailSignature).toBe("z\0w");
    expect(composite.length).toBe(3);
    expect(composite.indexOfKey("z")).toBe(1);
    expect(composite.indexOfKey("w")).toBe(2);
    expect(composite.at(1)?.body).toBe("part");

    run.append([row("z", "persisted")]);
    flushSync();

    expect(composite.tailSignature).toBe("w");
    expect(composite.length).toBe(3);
    expect(composite.at(1)?.body).toBe("persisted");
    expect(composite.indexOfKey("w")).toBe(2);
    dispose();
  });

  it("keeps a held row between the live rows it sat between", () => {
    const { run, composite, state, dispose } = mount([row("u"), row("g")], {
      isRetired: () => false,
    });
    run.seed([row("a")], "end");
    flushSync();

    expect(composite.length).toBe(3);

    state.tail = [row("u"), row("h")];
    flushSync();

    expect(composite.tail.map(({ id }) => id)).toEqual(["u", "g", "h"]);
    dispose();
  });

  it("drops a departing tail row when a different message replaces it", () => {
    const { run, composite, state, dispose } = mount([row("z", "part")]);
    run.seed([row("a")], "end");
    flushSync();

    expect(composite.tailSignature).toBe("z");

    state.tail = [row("w", "different message")];
    flushSync();

    expect(composite.tailSignature).toBe("w");
    expect(composite.length).toBe(2);
    expect(composite.indexOfKey("z")).toBeUndefined();
    dispose();
  });

  it("drops a held row once isRetired reports it will never reach the run", () => {
    const retired = $state({ ids: [] as readonly string[] });
    const { run, composite, state, dispose } = mount([row("z", "part")], {
      isRetired: ({ id }) => retired.ids.includes(id),
    });
    run.seed([row("a")], "end");
    flushSync();

    expect(composite.length).toBe(2);

    state.tail = [row("w", "replacement")];
    flushSync();

    expect(composite.length).toBe(3);

    retired.ids = ["z"];
    flushSync();

    expect(composite.tailSignature).toBe("w");
    expect(composite.length).toBe(2);
    expect(composite.indexOfKey("z")).toBeUndefined();
    expect(composite.indexOfKey("w")).toBe(1);
    dispose();
  });

  it("drops a held row the run will never carry once the run reaches past it", () => {
    const proof: { run: RowRun<Row> | null } = { run: null };
    const { run, composite, state, dispose } = mount([row("m:3", "ghost")], {
      isRetired: () => proof.run?.hasKey("m:5") === true,
    });
    proof.run = run;
    run.seed([row("a")], "end");
    flushSync();

    expect(composite.tailSignature).toBe("m:3");

    state.tail = [];
    flushSync();

    expect(composite.tailSignature).toBe("m:3");

    run.seed([row("a"), row("m:4"), row("m:5")], "end");
    flushSync();

    expect(composite.tailSignature).toBe("");
    expect(composite.length).toBe(3);
    expect(composite.indexOfKey("m:3")).toBeUndefined();
    dispose();
  });

  it("never retires a row the consumer still supplies", () => {
    const { run, composite, dispose } = mount([row("z", "part")], { isRetired: () => true });
    run.seed([row("a")], "end");
    flushSync();

    expect(composite.length).toBe(2);
    expect(composite.indexOfKey("z")).toBe(1);
    dispose();
  });

  it("holds the tail signature steady while only tail content changes", () => {
    const { run, composite, state, dispose } = mount([row("z", "part")]);
    run.seed([row("a")], "end");
    flushSync();

    const initial = composite.tailSignature;
    expect(initial).toBe("z");

    state.tail = [row("z", "partial answer")];
    flushSync();

    expect(composite.tailSignature).toBe(initial);
    expect(composite.length).toBe(2);
    expect(composite.at(1)?.body).toBe("partial answer");

    state.tail = [row("w", "different message")];
    flushSync();

    expect(composite.tailSignature).toBe("w");
    dispose();
  });

  describe("with compareRows", () => {
    it("places tail rows at their sorted position among the run rows", () => {
      const { run, composite, dispose } = mount([row("d", "live"), row("b", "live")], {
        compareRows: byId,
      });
      run.seed([row("a"), row("c"), row("e")], "end");
      flushSync();

      expect(composite.length).toBe(5);
      expect(Array.from({ length: 5 }, (_, index) => composite.keyAt(index))).toEqual([
        "a",
        "b",
        "c",
        "d",
        "e",
      ]);
      expect(composite.at(1)?.body).toBe("live");
      expect(composite.at(5)).toBeUndefined();
      expect(composite.at(-1)).toBeUndefined();
      expect(["a", "b", "c", "d", "e"].map((key) => composite.indexOfKey(key))).toEqual([
        0, 1, 2, 3, 4,
      ]);
      expect([0, 1, 2, 3, 4].map((index) => composite.isTailIndex(index))).toEqual([
        false,
        true,
        false,
        true,
        false,
      ]);
      expect(composite.tail.map(({ id }) => id)).toEqual(["b", "d"]);
      expect(composite.tailIndices).toEqual([1, 3]);
      dispose();
    });

    it("places tail rows before the run or after it when they sort there", () => {
      const { run, composite, dispose } = mount([row("z"), row("a")], { compareRows: byId });
      run.seed([row("m"), row("n")], "end");
      flushSync();

      expect(Array.from({ length: 4 }, (_, index) => composite.keyAt(index))).toEqual([
        "a",
        "m",
        "n",
        "z",
      ]);
      expect(composite.indexOfKey("m")).toBe(1);
      expect(composite.indexOfKey("n")).toBe(2);
      expect(composite.indexOfKey("z")).toBe(3);
      expect(composite.isTailIndex(0)).toBe(true);
      expect(composite.isTailIndex(3)).toBe(true);
      dispose();
    });

    it("drops a sorted tail row once the run carries its key", () => {
      const { run, composite, dispose } = mount([row("b", "live"), row("d", "live")], {
        compareRows: byId,
      });
      run.seed([row("a"), row("c"), row("e")], "end");
      flushSync();

      run.insertAt(1, row("b", "persisted"));
      flushSync();

      expect(composite.length).toBe(5);
      expect(composite.tail.map(({ id }) => id)).toEqual(["d"]);
      expect(composite.at(1)?.body).toBe("persisted");
      expect(composite.isTailIndex(1)).toBe(false);
      expect(composite.indexOfKey("d")).toBe(3);
      expect(composite.indexOfKey("e")).toBe(4);
      dispose();
    });

    it("sorts a held row back into place among the run rows", () => {
      const { run, composite, state, dispose } = mount([row("b", "done")], {
        compareRows: byId,
        isRetired: () => false,
      });
      run.seed([row("a"), row("e")], "end");
      flushSync();

      expect(composite.keyAt(1)).toBe("b");

      state.tail = [row("c", "streaming")];
      flushSync();

      expect(Array.from({ length: 4 }, (_, index) => composite.keyAt(index))).toEqual([
        "a",
        "b",
        "c",
        "e",
      ]);
      expect(composite.at(1)?.body).toBe("done");
      dispose();
    });

    it("keeps tail placement identity while only tail content changes", () => {
      const { run, composite, state, dispose } = mount([row("b", "part")], {
        compareRows: byId,
      });
      run.seed([row("a"), row("c")], "end");
      flushSync();

      const placement = composite.tailIndices;
      state.tail = [row("b", "partial answer")];
      flushSync();

      expect(composite.tailIndices).toBe(placement);
      expect(composite.at(1)?.body).toBe("partial answer");

      run.prepend([row("0")]);
      flushSync();

      expect(composite.tailIndices).not.toBe(placement);
      expect(composite.tailIndices).toEqual([2]);
      dispose();
    });
  });

  describe("hidden rows", () => {
    const keysOf = (composite: CompositeRows<Row>) =>
      Array.from({ length: composite.length }, (_, index) => composite.keyAt(index));

    it("leaves hidden rows in the run but out of the addressed rows", () => {
      const { run, composite, dispose } = mount([], { hidden: new Set(["b", "c"]) });
      run.seed([row("a"), row("b"), row("c"), row("d")], "end");
      flushSync();

      expect(run.length).toBe(4);
      expect(composite.length).toBe(2);
      expect(keysOf(composite)).toEqual(["a", "d"]);
      expect(composite.indexOfKey("d")).toBe(1);
      expect(composite.indexOfKey("b")).toBeUndefined();
      expect(composite.runRows).toBe(run.rows);
      dispose();
    });

    it("re-addresses rows when a key is hidden or shown again", () => {
      const { run, composite, state, dispose } = mount();
      run.seed([row("a"), row("b"), row("c")], "end");
      flushSync();

      expect(keysOf(composite)).toEqual(["a", "b", "c"]);

      state.hidden = new Set(["a"]);
      flushSync();

      expect(keysOf(composite)).toEqual(["b", "c"]);
      expect(composite.indexOfKey("c")).toBe(1);

      state.hidden = new Set();
      flushSync();

      expect(keysOf(composite)).toEqual(["a", "b", "c"]);
      expect(composite.indexOfKey("c")).toBe(2);
      dispose();
    });

    it("places tail rows among the visible rows only", () => {
      const { run, composite, dispose } = mount([row("c")], {
        compareRows: byId,
        hidden: new Set(["b"]),
      });
      run.seed([row("a"), row("b"), row("d")], "end");
      flushSync();

      expect(keysOf(composite)).toEqual(["a", "c", "d"]);
      expect(composite.tailIndices).toEqual([1]);
      expect(composite.indexOfKey("d")).toBe(2);
      dispose();
    });

    it("keeps a hidden key out of the tail as well", () => {
      const { run, composite, dispose } = mount([row("y"), row("z")], { hidden: new Set(["y"]) });
      run.seed([row("a")], "end");
      flushSync();

      expect(keysOf(composite)).toEqual(["a", "z"]);
      expect(composite.indexOfKey("y")).toBeUndefined();
      dispose();
    });

    it("maps a range of addressed rows back to the run, hidden rows included", () => {
      const { run, composite, dispose } = mount([], { hidden: new Set(["b", "c", "e"]) });
      run.seed([row("a"), row("b"), row("c"), row("d"), row("e"), row("f")], "end");
      flushSync();

      expect(composite.runRange({ startIndex: 0, endIndex: 0 })).toEqual({
        startIndex: 0,
        endIndex: 2,
      });
      expect(composite.runRange({ startIndex: 1, endIndex: 1 })).toEqual({
        startIndex: 3,
        endIndex: 4,
      });
      expect(composite.runRange({ startIndex: 1, endIndex: 2 })).toEqual({
        startIndex: 3,
        endIndex: 5,
      });
      expect(composite.runRange({ startIndex: 0, endIndex: 9 })).toEqual({
        startIndex: 0,
        endIndex: 5,
      });
      expect(composite.runRange(null)).toBeNull();
      dispose();
    });

    it("counts the hidden run rows past the first and last visible ones", () => {
      const { run, composite, state, dispose } = mount([], { hidden: new Set(["a", "d", "e"]) });
      run.seed([row("a"), row("b"), row("c"), row("d"), row("e")], "end");
      flushSync();

      expect(composite.hiddenBeyond("start")).toBe(1);
      expect(composite.hiddenBeyond("end")).toBe(2);

      state.hidden = new Set(["a", "b", "c", "d", "e"]);
      flushSync();

      expect(composite.hiddenBeyond("start")).toBe(5);
      expect(composite.hiddenBeyond("end")).toBe(5);

      state.hidden = new Set();
      flushSync();

      expect(composite.hiddenBeyond("start")).toBe(0);
      expect(composite.hiddenBeyond("end")).toBe(0);
      dispose();
    });

    it("passes a range through untouched while nothing is hidden", () => {
      const { run, composite, dispose } = mount();
      run.seed([row("a"), row("b")], "end");
      flushSync();

      const range = { startIndex: 0, endIndex: 1 };

      expect(composite.runRange(range)).toBe(range);
      dispose();
    });
  });
});
