import { describe, expect, it } from "vitest";
import { dedupeAgainstRun, diffLiveWindow } from "./pageDiff";

interface Row {
  id: string;
  body: string;
}

const row = (id: string, body = ""): Row => ({ id, body });
const keyOf = (r: Row) => r.id;

const runOf = (rows: Row[]) => {
  const posByKey = new Map(rows.map((r, index) => [r.id, index]));
  return {
    runRows: rows,
    indexOfKey: (key: string | number) => posByKey.get(String(key)),
    keyOf,
  };
};

describe("diffLiveWindow at the start edge", () => {
  it("splices fresh head arrivals ahead of the overlap", () => {
    const diff = diffLiveWindow({
      window: [row("n2"), row("n1"), row("a"), row("b")],
      edge: "start",
      ...runOf([row("a"), row("b"), row("c")]),
    });

    expect(diff.kind).toBe("splice");
    if (diff.kind === "splice") {
      expect(diff.rows.map(keyOf)).toEqual(["n2", "n1", "a", "b", "c"]);
    }
  });

  it("splices interior arrivals that appear below the first overlap", () => {
    const diff = diffLiveWindow({
      window: [row("r51"), row("r50"), row("r49"), row("r48")],
      edge: "start",
      ...runOf([row("r51"), row("r49"), row("r48"), row("r47")]),
    });

    expect(diff.kind).toBe("splice");
    if (diff.kind === "splice") {
      expect(diff.rows.map(keyOf)).toEqual(["r51", "r50", "r49", "r48", "r47"]);
    }
  });

  it("re-enters a row that left and came back across deliveries", () => {
    const shared = runOf([row("a"), row("b"), row("c"), row("d")]);
    const removal = diffLiveWindow({ window: [row("a"), row("c")], edge: "start", ...shared });

    expect(removal.kind).toBe("splice");
    if (removal.kind === "splice") {
      expect(removal.rows.map(keyOf)).toEqual(["a", "c", "d"]);

      const back = diffLiveWindow({
        window: [row("a"), row("b"), row("c")],
        edge: "start",
        ...runOf(removal.rows as Row[]),
      });
      expect(back.kind).toBe("splice");
      if (back.kind === "splice") expect(back.rows.map(keyOf)).toEqual(["a", "b", "c", "d"]);
    }
  });

  it("applies in-window reorders through the splice", () => {
    const diff = diffLiveWindow({
      window: [row("b"), row("a"), row("c")],
      edge: "start",
      ...runOf([row("a"), row("b"), row("c"), row("d")]),
    });

    expect(diff.kind).toBe("splice");
    if (diff.kind === "splice") expect(diff.rows.map(keyOf)).toEqual(["b", "a", "c", "d"]);
  });

  it("absorbs a window identical in shape to the covered span", () => {
    const diff = diffLiveWindow({
      window: [row("a", "edited"), row("b")],
      edge: "start",
      ...runOf([row("a"), row("b"), row("c")]),
    });

    expect(diff.kind).toBe("absorb");
    if (diff.kind === "absorb") {
      expect(diff.updates.get("a")?.body).toBe("edited");
      expect([...diff.updates.keys()]).toEqual(["a", "b"]);
    }
  });

  it("is idempotent: re-diffing a spliced run absorbs", () => {
    const shared = runOf([row("r51"), row("r49"), row("r48")]);
    const window = [row("r51"), row("r50"), row("r49"), row("r48")];
    const first = diffLiveWindow({ window, edge: "start", ...shared });

    expect(first.kind).toBe("splice");
    if (first.kind === "splice") {
      const second = diffLiveWindow({ window, edge: "start", ...runOf(first.rows as Row[]) });
      expect(second.kind).toBe("absorb");
    }
  });

  it("flags empty and non-overlapping windows as disjoint against a non-empty run", () => {
    const shared = runOf([row("a"), row("b")]);

    expect(diffLiveWindow({ window: [row("x")], edge: "start", ...shared }).kind).toBe("disjoint");
    expect(diffLiveWindow({ window: [], edge: "start", ...shared }).kind).toBe("disjoint");
  });
});

describe("diffLiveWindow at the end edge", () => {
  it("splices fresh and interior tail arrivals after the overlap", () => {
    const diff = diffLiveWindow({
      window: [row("c"), row("x"), row("d"), row("n1")],
      edge: "end",
      ...runOf([row("a"), row("b"), row("c"), row("d")]),
    });

    expect(diff.kind).toBe("splice");
    if (diff.kind === "splice") {
      expect(diff.rows.map(keyOf)).toEqual(["a", "b", "c", "x", "d", "n1"]);
    }
  });

  it("absorbs an identical tail span and stays disjoint-aware", () => {
    const absorb = diffLiveWindow({
      window: [row("c", "new"), row("d")],
      edge: "end",
      ...runOf([row("a"), row("b"), row("c"), row("d")]),
    });
    const disjoint = diffLiveWindow({
      window: [row("x")],
      edge: "end",
      ...runOf([row("a"), row("b")]),
    });

    expect(absorb.kind).toBe("absorb");
    if (absorb.kind === "absorb") expect(absorb.updates.get("c")?.body).toBe("new");
    expect(disjoint.kind).toBe("disjoint");
  });
});

describe("dedupeAgainstRun", () => {
  it("drops rows already in the run and internal duplicates", () => {
    const present = new Set(["a"]);
    const deduped = dedupeAgainstRun({
      rows: [row("a"), row("b"), row("b"), row("c")],
      hasKey: (key) => present.has(String(key)),
      keyOf,
    });

    expect(deduped.map(keyOf)).toEqual(["b", "c"]);
  });
});
