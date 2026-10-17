/// <reference types="jest" />

import type { ChatRowEntry } from "./types";
import { buildEntries, entriesByKey, mergeWindow, sameEntries } from "./chatMerge";

interface Row {
  id: string;
}

const row = (id: string): Row => ({ id });
const keyOf = ({ id }: Row) => id;
const rowsOf = (keys: string[]) => keys.map(row);
const ids = (merged: readonly Row[]) => merged.map(keyOf);
const noEntries = new Map<string, ChatRowEntry<Row>>();

describe("mergeWindow", () => {
  it("concatenates ascending page segments in window order", () => {
    const merged = mergeWindow({
      segments: [
        rowsOf(["a"]),
        rowsOf(["b", "c"]),
        rowsOf(["d", "e"]),
        rowsOf(["f"]),
        rowsOf(["g", "h"]),
      ],
      keyOf,
    });

    expect(ids(merged)).toEqual(["a", "b", "c", "d", "e", "f", "g", "h"]);
  });

  it("keeps the first copy when pages overlap", () => {
    const merged = mergeWindow({
      segments: [rowsOf(["b", "c"]), rowsOf(["b", "c", "d"]), rowsOf(["d", "e"])],
      keyOf,
    });

    expect(ids(merged)).toEqual(["b", "c", "d", "e"]);
  });

  it("skips pages that have not hydrated yet", () => {
    const merged = mergeWindow({ segments: [[], rowsOf(["a"]), []], keyOf });

    expect(ids(merged)).toEqual(["a"]);
  });
});

describe("buildEntries", () => {
  it("carries neighbours and the first unread flag", () => {
    const thread = rowsOf(["a", "b", "c"]);
    const [first, middle, last] = buildEntries({
      rows: thread,
      keyOf,
      firstUnreadKey: "b",
      previous: noEntries,
    });

    expect(first).toMatchObject({ key: "a", previous: undefined, next: thread[1] });
    expect(middle).toMatchObject({ key: "b", isFirstUnread: true });
    expect(last).toMatchObject({ key: "c", previous: thread[1], next: undefined });
  });

  it("reuses untouched entries so recycled cells skip re-rendering", () => {
    const rows = ["a", "b", "c"].map(row);
    const before = buildEntries({ rows, keyOf, firstUnreadKey: null, previous: noEntries });
    const after = buildEntries({
      rows: [...rows, row("d")],
      keyOf,
      firstUnreadKey: null,
      previous: entriesByKey(before),
    });

    expect(after[0]).toBe(before[0]);
    expect(after[1]).toBe(before[1]);
    expect(after[2]).not.toBe(before[2]);
    expect(after[2]?.next?.id).toBe("d");
  });

  it("rebuilds a row whose unread flag moves", () => {
    const rows = ["a", "b"].map(row);
    const before = buildEntries({ rows, keyOf, firstUnreadKey: "b", previous: noEntries });
    const after = buildEntries({
      rows,
      keyOf,
      firstUnreadKey: "a",
      previous: entriesByKey(before),
    });

    expect(after[0]).not.toBe(before[0]);
    expect(after[1]).not.toBe(before[1]);
  });

  it("compares entry lists by identity", () => {
    const rows = ["a", "b"].map(row);
    const before = buildEntries({ rows, keyOf, firstUnreadKey: null, previous: noEntries });
    const again = buildEntries({
      rows,
      keyOf,
      firstUnreadKey: null,
      previous: entriesByKey(before),
    });

    expect(sameEntries(before, again)).toBe(true);
    expect(sameEntries(before, again.slice(1))).toBe(false);
  });
});
