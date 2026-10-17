/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { beforePostEstimate, beforePostItems } from "./beforePostItems";

const decision = { kind: "decision" as const, decisionId: "d1", title: "Ship it" };
const memory = { kind: "call" as const, memoryId: "m1", title: "From the call" };
const owner = { memberId: "p1", name: "Ada" };
const hit = (id: string) => ({ id, title: id });

describe("beforePostItems", () => {
  it("returns nothing when there is nothing to show", () => {
    expect(beforePostItems({ decisions: [], owners: [], similar: [] })).toEqual([]);
  });

  it("orders settled, people and similar sections, each behind its header", () => {
    const items = beforePostItems({
      decisions: [decision, memory],
      owners: [owner],
      similar: [hit("a"), hit("b")],
    });

    expect(items.map((item) => item.key)).toEqual([
      "header:settled",
      "decision:d1",
      "memory:m1",
      "header:people",
      "owner:p1",
      "header:similar",
      "similar:a",
      "similar:b",
    ]);
  });

  it("skips the header of an empty section", () => {
    const items = beforePostItems({ decisions: [], owners: [], similar: [hit("a")] });

    expect(items.map((item) => item.kind)).toEqual(["header", "similar"]);
  });

  it("keeps each similar hit's rank for analytics", () => {
    const items = beforePostItems({ decisions: [], owners: [], similar: [hit("a"), hit("b")] });

    expect(items.flatMap((item) => (item.kind === "similar" ? [item.rank] : []))).toEqual([0, 1]);
  });
});

describe("beforePostEstimate", () => {
  it("sums the row heights", () => {
    const items = beforePostItems({ decisions: [decision], owners: [], similar: [] });

    expect(beforePostEstimate(items)).toBe(32 + 44);
  });
});
