/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { FOCUS_DEPTH_MAX, focusDepths } from "./chatFocusDepth";

const rows = (pattern: string) => [...pattern].map((cell) => cell === "F");

describe("focusDepths", () => {
  it("recedes rows further the further they sit from the focus", () => {
    expect(focusDepths(rows("..F.."))).toEqual([
      { depth: 2, side: "above" },
      { depth: 1, side: "above" },
      { depth: 0, side: null },
      { depth: 1, side: "below" },
      { depth: 2, side: "below" },
    ]);
  });

  it("measures each row from its nearest focused row", () => {
    expect(focusDepths(rows("F...F")).map(({ depth, side }) => [depth, side])).toEqual([
      [0, null],
      [1, "below"],
      [2, null],
      [1, "above"],
      [0, null],
    ]);
  });

  it("caps depth so far rows settle on one plane", () => {
    const depths = focusDepths(rows(`F${".".repeat(9)}`));

    expect(depths.at(-1)).toEqual({ depth: FOCUS_DEPTH_MAX, side: "below" });
  });

  it("puts every row on the far plane when no focused row is mounted", () => {
    expect(focusDepths(rows("...."))).toEqual(
      Array.from({ length: 4 }, () => ({ depth: FOCUS_DEPTH_MAX, side: null })),
    );
  });

  it("handles an empty list", () => {
    expect(focusDepths([])).toEqual([]);
  });
});
