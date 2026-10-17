/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { sameEntryRowProps, sameWithin } from "./rowEquality";

describe("sameWithin", () => {
  const row = { id: "row", user: { name: "Ada" } };

  it("treats the same reference as equal at any depth", () => {
    expect(sameWithin(0)(row, row)).toBe(true);
  });

  it("compares fresh wrappers around the same references at depth one", () => {
    expect(sameWithin(1)({ row, count: 2 }, { row, count: 2 })).toBe(true);
    expect(sameWithin(1)({ row, count: 2 }, { row, count: 3 })).toBe(false);
  });

  it("stops recursing once the depth runs out", () => {
    const fresh = { id: "row", user: { name: "Ada" } };

    expect(sameWithin(1)({ row }, { row: fresh })).toBe(false);
    expect(sameWithin(3)({ row }, { row: fresh })).toBe(true);
  });

  it("notices added, removed and renamed keys", () => {
    expect(sameWithin(1)({ a: 1 }, { a: 1, b: 2 })).toBe(false);
    expect(sameWithin(1)({ a: 1, b: undefined }, { a: 1, c: undefined })).toBe(false);
  });

  it("compares arrays element by element", () => {
    expect(sameWithin(1)([row, 1], [row, 1])).toBe(true);
    expect(sameWithin(1)([row, 1], [row])).toBe(false);
  });

  it("never treats maps or sets as plain records", () => {
    expect(sameWithin(2)(new Map([["a", 1]]), new Map([["a", 2]]))).toBe(false);
    expect(sameWithin(2)(new Set([1]), new Set([1]))).toBe(false);
  });

  it("separates null from an empty record", () => {
    expect(sameWithin(2)(null, {})).toBe(false);
    expect(sameWithin(2)({ line: null }, { line: null })).toBe(true);
  });
});

describe("sameEntryRowProps", () => {
  const membership = { id: "membership", role: "member" };
  const context = { now: 1 };
  const props = (count: number, selected = false) => ({
    context,
    selected,
    entry: {
      signal: { membership, unreadCount: count, lastMessage: { message: membership, mine: true } },
      line: { kind: "new", count },
    },
  });

  it("keeps a row whose rebuilt entry carries the same data", () => {
    expect(sameEntryRowProps(props(2), props(2))).toBe(true);
  });

  it("re-renders a row whose entry data changed", () => {
    expect(sameEntryRowProps(props(2), props(3))).toBe(false);
  });

  it("re-renders a row whose other props changed by reference", () => {
    expect(sameEntryRowProps(props(2), props(2, true))).toBe(false);
    expect(sameEntryRowProps(props(2), { ...props(2), context: { now: 1 } })).toBe(false);
  });

  it("re-renders a row when a source row was replaced", () => {
    const replaced = props(2);

    expect(
      sameEntryRowProps(props(2), {
        ...replaced,
        entry: {
          ...replaced.entry,
          signal: { ...replaced.entry.signal, membership: { id: "membership", role: "admin" } },
        },
      }),
    ).toBe(false);
  });
});
