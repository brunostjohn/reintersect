import { describe, expect, it } from "vitest";
import { flipDeltas } from "./rowMotion";

describe("flipDeltas", () => {
  it("reports the distance each surviving row must travel from its previous offset", () => {
    const previous = new Map([
      ["first", { x: 0, y: 0 }],
      ["second", { x: 0, y: 32 }],
      ["third", { x: 28, y: 64 }],
    ]);
    const next = new Map([
      ["second", { x: 0, y: 0 }],
      ["first", { x: 0, y: 32 }],
      ["third", { x: 0, y: 64 }],
    ]);

    expect(flipDeltas(previous, next)).toStrictEqual([
      { id: "second", dx: 0, dy: 32 },
      { id: "first", dx: 0, dy: -32 },
      { id: "third", dx: 28, dy: 0 },
    ]);
  });

  it("skips rows that are new or moved less than a pixel", () => {
    const previous = new Map([["first", { x: 0, y: 0 }]]);
    const next = new Map([
      ["first", { x: 0.25, y: 0.25 }],
      ["added", { x: 0, y: 32 }],
    ]);

    expect(flipDeltas(previous, next)).toStrictEqual([]);
  });
});
