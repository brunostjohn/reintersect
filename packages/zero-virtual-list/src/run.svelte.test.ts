import { describe, expect, it } from "vitest";
import { RowRun } from "./run.svelte";

interface Row {
  id: string;
  body: string;
}

const row = (id: string, body = ""): Row => ({ id, body });

const makeRun = () => new RowRun<Row>({ keyOf: (r) => r.id });

describe("RowRun", () => {
  it("seeds at the start edge and proves only that edge", () => {
    const run = makeRun();
    run.seed([row("a"), row("b")], "start");

    expect(run.rows.map((r) => r.id)).toEqual(["a", "b"]);
    expect(run.provenStart).toBe(true);
    expect(run.provenEnd).toBe(false);
    expect(run.indexOfKey("b")).toBe(1);
    expect(run.keyAt(0)).toBe("a");
    expect(run.hasKey("c")).toBe(false);
  });

  it("seeds at the end edge for end-anchored lists", () => {
    const run = makeRun();
    run.seed([row("a"), row("b")], "end");

    expect(run.provenStart).toBe(false);
    expect(run.provenEnd).toBe(true);
  });

  it("resets to a bracket island with both edges unproven", () => {
    const run = makeRun();
    run.seed([row("a")], "start");
    run.reset([row("t")]);

    expect(run.rows.map((r) => r.id)).toEqual(["t"]);
    expect(run.provenStart).toBe(false);
    expect(run.provenEnd).toBe(false);
  });

  it("prepends and appends while keeping the key map current", () => {
    const run = makeRun();
    run.seed([row("b")], "start");
    run.prepend([row("a")]);
    run.append([row("c")]);

    expect(run.rows.map((r) => r.id)).toEqual(["a", "b", "c"]);
    expect(run.indexOfKey("a")).toBe(0);
    expect(run.indexOfKey("c")).toBe(2);
  });

  it("keeps array identity stable when mutations are no-ops", () => {
    const run = makeRun();
    run.seed([row("a")], "start");
    const before = run.rows;
    run.prepend([]);
    run.append([]);
    run.absorb(new Map());
    run.removeKeys(new Set());

    expect(run.rows).toBe(before);
  });

  it("absorbs updates in place and skips identical objects", () => {
    const run = makeRun();
    const original = row("a", "old");
    run.seed([original, row("b")], "start");
    run.absorb(new Map([["a", row("a", "new")]]));
    const swapped = run.rows;
    run.absorb(new Map([["b", swapped[1] as Row]]));

    expect(swapped[0]?.body).toBe("new");
    expect(run.rows).toBe(swapped);
  });

  it("removes rows by key", () => {
    const run = makeRun();
    run.seed([row("a"), row("b"), row("c")], "start");
    run.removeKeys(new Set(["b"]));

    expect(run.rows.map((r) => r.id)).toEqual(["a", "c"]);
    expect(run.indexOfKey("c")).toBe(1);
    expect(run.hasKey("b")).toBe(false);
  });

  it("proves edges independently", () => {
    const run = makeRun();
    run.reset([row("t")]);
    run.proveStart();

    expect(run.provenStart).toBe(true);
    expect(run.provenEnd).toBe(false);

    run.proveEnd();

    expect(run.provenEnd).toBe(true);
  });
});
