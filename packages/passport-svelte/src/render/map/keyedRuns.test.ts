import { describe, expect, it } from "vitest";
import { alphaStep, createKeyedRuns, runItem } from "./keyedRuns";

const itemsOf = (runs: ReturnType<ReturnType<typeof createKeyedRuns>["drain"]>) =>
  runs.map(({ key, items }) => [key, Array.from(items, runItem)]);

describe("createKeyedRuns", () => {
  it("groups items by key in key order, keeping the order items arrived in", () => {
    const runs = createKeyedRuns();

    for (const [key, item] of [
      [130, 0],
      [16, 1],
      [130, 2],
      [16, 3],
      [70, 4],
    ]) {
      runs.add(key, item);
    }

    expect(itemsOf(runs.drain())).toEqual([
      [16, [1, 3]],
      [70, [4]],
      [130, [0, 2]],
    ]);
  });

  it("starts empty again after each read and grows past its first buffer", () => {
    const runs = createKeyedRuns();

    for (const item of Array.from({ length: 1000 }, (_, index) => index)) runs.add(item % 3, item);

    expect(runs.drain().map(({ items }) => items.length)).toEqual([334, 333, 333]);
    expect(runs.drain()).toEqual([]);
  });

  it("keeps any visible alpha at least one step above nothing", () => {
    expect([0, 0.001, 0.0156, 0.5, 1, 1.4].map(alphaStep)).toEqual([0, 1, 1, 32, 64, 64]);
  });
});
