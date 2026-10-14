import { describe, expect, it } from "vitest";
import { dedupeAgainstRun, diffLiveWindow, diffParkWindow } from "./pageDiff";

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
      short: false,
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
      short: false,
      ...runOf([row("r51"), row("r49"), row("r48"), row("r47")]),
    });

    expect(diff.kind).toBe("splice");
    if (diff.kind === "splice") {
      expect(diff.rows.map(keyOf)).toEqual(["r51", "r50", "r49", "r48", "r47"]);
    }
  });

  it("re-enters a row that left and came back across deliveries", () => {
    const shared = runOf([row("a"), row("b"), row("c"), row("d")]);
    const removal = diffLiveWindow({
      window: [row("a"), row("c")],
      edge: "start",
      short: false,
      ...shared,
    });

    expect(removal.kind).toBe("splice");
    if (removal.kind === "splice") {
      expect(removal.rows.map(keyOf)).toEqual(["a", "c", "d"]);

      const back = diffLiveWindow({
        window: [row("a"), row("b"), row("c")],
        edge: "start",
        short: false,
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
      short: false,
      ...runOf([row("a"), row("b"), row("c"), row("d")]),
    });

    expect(diff.kind).toBe("splice");
    if (diff.kind === "splice") expect(diff.rows.map(keyOf)).toEqual(["b", "a", "c", "d"]);
  });

  it("absorbs a window identical in shape to the covered span", () => {
    const diff = diffLiveWindow({
      window: [row("a", "edited"), row("b")],
      edge: "start",
      short: false,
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
    const first = diffLiveWindow({ window, edge: "start", short: false, ...shared });

    expect(first.kind).toBe("splice");
    if (first.kind === "splice") {
      const second = diffLiveWindow({
        window,
        edge: "start",
        short: false,
        ...runOf(first.rows as Row[]),
      });
      expect(second.kind).toBe("absorb");
    }
  });

  it("flags empty and non-overlapping windows as disjoint against a non-empty run", () => {
    const shared = runOf([row("a"), row("b")]);

    expect(
      diffLiveWindow({ window: [row("x")], edge: "start", short: false, ...shared }).kind,
    ).toBe("disjoint");
    expect(diffLiveWindow({ window: [], edge: "start", short: false, ...shared }).kind).toBe(
      "disjoint",
    );
  });
});

describe("diffLiveWindow at the end edge", () => {
  it("splices fresh and interior tail arrivals after the overlap", () => {
    const diff = diffLiveWindow({
      window: [row("c"), row("x"), row("d"), row("n1")],
      edge: "end",
      short: false,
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
      short: false,
      ...runOf([row("a"), row("b"), row("c"), row("d")]),
    });
    const disjoint = diffLiveWindow({
      window: [row("x")],
      edge: "end",
      short: false,
      ...runOf([row("a"), row("b")]),
    });

    expect(absorb.kind).toBe("absorb");
    if (absorb.kind === "absorb") expect(absorb.updates.get("c")?.body).toBe("new");
    expect(disjoint.kind).toBe("disjoint");
  });

  it("drops the oldest rows a short window no longer holds", () => {
    const diff = diffLiveWindow({
      window: [row("b"), row("c"), row("d")],
      edge: "end",
      short: true,
      ...runOf([row("a"), row("b"), row("c"), row("d")]),
    });

    expect(diff.kind).toBe("splice");
    if (diff.kind === "splice") expect(diff.rows.map(keyOf)).toEqual(["b", "c", "d"]);
  });

  it("absorbs a short window that still matches the whole run", () => {
    const diff = diffLiveWindow({
      window: [row("a"), row("b", "edited"), row("c")],
      edge: "end",
      short: true,
      ...runOf([row("a"), row("b"), row("c")]),
    });

    expect(diff.kind).toBe("absorb");
    if (diff.kind === "absorb") expect(diff.updates.get("b")?.body).toBe("edited");
  });
});

describe("diffLiveWindow on a short window at the start edge", () => {
  it("drops trailing rows the window no longer holds", () => {
    const diff = diffLiveWindow({
      window: [row("a"), row("b")],
      edge: "start",
      short: true,
      ...runOf([row("a"), row("b"), row("c")]),
    });

    expect(diff.kind).toBe("splice");
    if (diff.kind === "splice") expect(diff.rows.map(keyOf)).toEqual(["a", "b"]);
  });

  it("keeps rows past a full window, which cannot see that far", () => {
    const diff = diffLiveWindow({
      window: [row("a"), row("b")],
      edge: "start",
      short: false,
      ...runOf([row("a"), row("b"), row("c")]),
    });

    expect(diff.kind).toBe("absorb");
  });
});

describe("diffParkWindow", () => {
  it("absorbs a positionally identical window below the anchor", () => {
    const diff = diffParkWindow({
      window: [row("b", "edited"), row("c")],
      anchorKey: "a",
      short: false,
      provenEnd: false,
      ...runOf([row("a"), row("b"), row("c"), row("d")]),
    });

    expect(diff.kind).toBe("absorb");
    if (diff.kind === "absorb") {
      expect(diff.updates.get("b")?.body).toBe("edited");
      expect([...diff.updates.keys()]).toEqual(["b", "c"]);
    }
  });

  it("splices interior arrivals between overlaps", () => {
    const diff = diffParkWindow({
      window: [row("b"), row("x"), row("c")],
      anchorKey: "a",
      short: false,
      provenEnd: false,
      ...runOf([row("a"), row("b"), row("c"), row("d")]),
    });

    expect(diff.kind).toBe("splice");
    if (diff.kind === "splice") {
      expect(diff.rows.map(keyOf)).toEqual(["a", "b", "x", "c", "d"]);
    }
  });

  it("removes covered rows missing from the window", () => {
    const diff = diffParkWindow({
      window: [row("b"), row("d")],
      anchorKey: "a",
      short: false,
      provenEnd: false,
      ...runOf([row("a"), row("b"), row("c"), row("d"), row("e")]),
    });

    expect(diff.kind).toBe("splice");
    if (diff.kind === "splice") expect(diff.rows.map(keyOf)).toEqual(["a", "b", "d", "e"]);
  });

  it("falls back to the first overlapping window row when the anchor was deleted", () => {
    const diff = diffParkWindow({
      window: [row("b", "fresh"), row("c")],
      anchorKey: "gone",
      short: false,
      provenEnd: false,
      ...runOf([row("a"), row("b"), row("c"), row("d")]),
    });

    expect(diff.kind).toBe("absorb");
    if (diff.kind === "absorb") expect(diff.updates.get("b")?.body).toBe("fresh");
  });

  it("noops when neither the anchor nor any window row resolves in the run", () => {
    const diff = diffParkWindow({
      window: [row("x"), row("y")],
      anchorKey: "gone",
      short: false,
      provenEnd: false,
      ...runOf([row("a"), row("b")]),
    });

    expect(diff.kind).toBe("noop");
  });

  it("noops on a full window with no overlap below a resolved anchor", () => {
    const diff = diffParkWindow({
      window: [row("x"), row("y")],
      anchorKey: "b",
      short: false,
      provenEnd: false,
      ...runOf([row("a"), row("b")]),
    });

    expect(diff.kind).toBe("noop");
  });

  it("replaces through the run end on a short window", () => {
    const diff = diffParkWindow({
      window: [row("b")],
      anchorKey: "a",
      short: true,
      provenEnd: false,
      ...runOf([row("a"), row("b"), row("c"), row("d"), row("e")]),
    });

    expect(diff.kind).toBe("splice");
    if (diff.kind === "splice") expect(diff.rows.map(keyOf)).toEqual(["a", "b"]);
  });

  it("mass-deletes the covered tail on a short empty window", () => {
    const diff = diffParkWindow({
      window: [],
      anchorKey: "a",
      short: true,
      provenEnd: false,
      ...runOf([row("a"), row("b"), row("c")]),
    });

    expect(diff.kind).toBe("splice");
    if (diff.kind === "splice") expect(diff.rows.map(keyOf)).toEqual(["a"]);
  });

  it("keeps short-window arrivals past the old tail", () => {
    const diff = diffParkWindow({
      window: [row("b"), row("x")],
      anchorKey: "a",
      short: true,
      provenEnd: false,
      ...runOf([row("a"), row("b")]),
    });

    expect(diff.kind).toBe("splice");
    if (diff.kind === "splice") expect(diff.rows.map(keyOf)).toEqual(["a", "b", "x"]);
  });

  it("drops beyond-tail rows unless the end is proven", () => {
    const shared = runOf([row("a"), row("b"), row("c")]);
    const dropped = diffParkWindow({
      window: [row("b"), row("c"), row("x")],
      anchorKey: "a",
      short: false,
      provenEnd: false,
      ...shared,
    });
    const appended = diffParkWindow({
      window: [row("b"), row("c"), row("x")],
      anchorKey: "a",
      short: false,
      provenEnd: true,
      ...shared,
    });

    expect(dropped.kind).toBe("absorb");
    if (dropped.kind === "absorb") expect([...dropped.updates.keys()]).toEqual(["b", "c"]);
    expect(appended.kind).toBe("splice");
    if (appended.kind === "splice") {
      expect(appended.rows.map(keyOf)).toEqual(["a", "b", "c", "x"]);
    }
  });

  it("drops alias rows resolving outside the covered slice", () => {
    const diff = diffParkWindow({
      window: [row("c"), row("a", "alias"), row("d")],
      anchorKey: "b",
      short: false,
      provenEnd: false,
      ...runOf([row("a"), row("b"), row("c"), row("d")]),
    });

    expect(diff.kind).toBe("absorb");
    if (diff.kind === "absorb") expect([...diff.updates.keys()]).toEqual(["c", "d"]);
  });

  it("covers from the run start on a null anchor", () => {
    const diff = diffParkWindow({
      window: [row("n"), row("a"), row("b")],
      anchorKey: null,
      short: false,
      provenEnd: false,
      ...runOf([row("a"), row("b"), row("c")]),
    });

    expect(diff.kind).toBe("splice");
    if (diff.kind === "splice") expect(diff.rows.map(keyOf)).toEqual(["n", "a", "b", "c"]);
  });

  it("drops full-window rows past the deepest overlap instead of faking adjacency", () => {
    const diff = diffParkWindow({
      window: [row("b", "live"), row("x")],
      anchorKey: "a",
      short: false,
      provenEnd: false,
      ...runOf([row("a"), row("b"), row("c"), row("d")]),
    });

    expect(diff.kind).toBe("absorb");
    if (diff.kind === "absorb") expect([...diff.updates.keys()]).toEqual(["b"]);
  });

  it("is idempotent: re-diffing a spliced run absorbs", () => {
    const window = [row("b"), row("x"), row("c")];
    const first = diffParkWindow({
      window,
      anchorKey: "a",
      short: false,
      provenEnd: false,
      ...runOf([row("a"), row("b"), row("c"), row("d")]),
    });

    expect(first.kind).toBe("splice");
    if (first.kind === "splice") {
      const second = diffParkWindow({
        window,
        anchorKey: "a",
        short: false,
        provenEnd: false,
        ...runOf(first.rows as Row[]),
      });
      expect(second.kind).toBe("absorb");
    }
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
