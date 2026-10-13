import { describe, expect, it } from "@effect/vitest";
import { Array, Order } from "effect";
import {
  interleaveByKind,
  kindQuotas,
  productionSlices,
  seededOrder,
  stratifiedOrder,
} from "#evals/memory/production/sample";

const HOUR = 3_600_000;

describe("seededOrder", () => {
  it("is deterministic for a seed and changes with the seed", () => {
    const items = Array.makeBy(20, (index) => `t${index}`);
    const once = seededOrder({ items, key: (item) => item, seed: "1" });

    expect(seededOrder({ items, key: (item) => item, seed: "1" })).toStrictEqual(once);
    expect(seededOrder({ items, key: (item) => item, seed: "2" })).not.toStrictEqual(once);
    expect(Array.sort(once, Order.string)).toStrictEqual(Array.sort(items, Order.string));
  });
});

describe("stratifiedOrder", () => {
  it("alternates positives and negatives and keeps the rest of the larger stratum", () => {
    const items = [
      { id: "p1", count: 2 },
      { id: "p2", count: 1 },
      { id: "n1", count: 0 },
      { id: "n2", count: 0 },
      { id: "n3", count: 0 },
    ];
    const ordered = stratifiedOrder({
      items,
      key: ({ id }) => id,
      positive: ({ count }) => count > 0,
      seed: "1",
    });
    const pattern = Array.map(ordered, ({ count }) => (count > 0 ? "p" : "n"));

    expect(pattern).toStrictEqual(["p", "n", "p", "n", "n"]);
  });
});

describe("kindQuotas", () => {
  it("gives every kind the per-kind quota when there is no overall cap", () => {
    expect(
      Object.fromEntries(kindQuotas({ kinds: ["a", "b"], maxWindows: null, perKind: 150 })),
    ).toStrictEqual({ a: 150, b: 150 });
  });

  it("spreads an overall cap across kinds in name order", () => {
    expect(
      Object.fromEntries(kindQuotas({ kinds: ["a", "b", "c"], maxWindows: 10, perKind: 150 })),
    ).toStrictEqual({ a: 4, b: 3, c: 3 });
  });
});

describe("interleaveByKind", () => {
  it("round-robins kinds so a limit samples every kind", () => {
    const items = [
      { id: "c1", kind: "coding" },
      { id: "c2", kind: "coding" },
      { id: "c3", kind: "coding" },
      { id: "x1", kind: "connector" },
    ];

    expect(
      Array.map(interleaveByKind({ items, kind: ({ kind }) => kind }), ({ id }) => id),
    ).toStrictEqual(["c1", "x1", "c2", "c3"]);
  });
});

describe("productionSlices", () => {
  it("covers the range with slices of the requested length, the last one clipped", () => {
    const slices = productionSlices({
      range: { startMs: 0, endMs: 50 * HOUR },
      sliceHours: 24,
      seed: "1",
    });
    const ordered = Array.sort(
      slices,
      Order.mapInput(Order.number, ({ startMs }: { readonly startMs: number }) => startMs),
    );

    expect(ordered).toStrictEqual([
      { startMs: 0, endMs: 24 * HOUR },
      { startMs: 24 * HOUR, endMs: 48 * HOUR },
      { startMs: 48 * HOUR, endMs: 50 * HOUR },
    ]);
  });
});
