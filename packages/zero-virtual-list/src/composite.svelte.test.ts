import { flushSync } from "svelte";
import { describe, expect, it } from "vitest";
import { CompositeRows } from "./composite.svelte";
import { RowRun } from "./run.svelte";

interface Row {
  id: string;
  body: string;
}

const row = (id: string, body = ""): Row => ({ id, body });

const mount = (initialTail: readonly Row[] = []) => {
  const state = $state({ tail: initialTail });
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
});
