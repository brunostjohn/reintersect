import { describe, expect, it } from "vitest";
import { flipDeltas } from "./rowMotion";

describe("flipDeltas", () => {
  it("reports the distance each surviving row must travel from its previous offset", () => {
    const previous = new Map([
      ["first", 0],
      ["second", 32],
      ["third", 64],
    ]);
    const next = new Map([
      ["second", 0],
      ["first", 32],
      ["third", 64],
    ]);

    expect(flipDeltas(previous, next)).toStrictEqual([
      { id: "second", delta: 32 },
      { id: "first", delta: -32 },
    ]);
  });

  it("skips rows that are new or moved less than a pixel", () => {
    const previous = new Map([["first", 0]]);
    const next = new Map([
      ["first", 0.25],
      ["added", 32],
    ]);

    expect(flipDeltas(previous, next)).toStrictEqual([]);
  });
});
