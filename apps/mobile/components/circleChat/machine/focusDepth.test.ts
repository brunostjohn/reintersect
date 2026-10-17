/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import {
  FOCUS_REDUCED_OPACITY,
  focusCells,
  focusLook,
  NO_FOCUS_CELLS,
  returningCells,
} from "./focusDepth";

const order = [
  { key: "a1", conversationId: "a" },
  { key: "x", conversationId: null },
  { key: "b1", conversationId: "b" },
  { key: "a2", conversationId: "a" },
  { key: "b2", conversationId: "b" },
  { key: "b3", conversationId: "b" },
];

describe("focusCells", () => {
  it("is empty while nothing is focused", () => {
    expect(focusCells({ order, focused: [] })).toBe(NO_FOCUS_CELLS);
  });

  it("measures each row's distance from the nearest focused row and its side", () => {
    const cells = focusCells({ order, focused: ["a"] });

    expect(cells.a1).toStrictEqual({ depth: 0, drift: 0, phase: "dim" });
    expect(cells.x).toStrictEqual({ depth: 1, drift: -1, phase: "dim" });
    expect(cells.b1).toStrictEqual({ depth: 1, drift: 1, phase: "dim" });
    expect(cells.b2).toStrictEqual({ depth: 1, drift: -1, phase: "dim" });
    expect(cells.b3).toStrictEqual({ depth: 2, drift: -1, phase: "dim" });
  });

  it("holds a row still when it sits midway between focused rows", () => {
    const cells = focusCells({ order, focused: ["b"] });

    expect(cells.a2).toStrictEqual({ depth: 1, drift: 0, phase: "dim" });
  });

  it("rewinds the same depths when focus clears", () => {
    const cells = returningCells(focusCells({ order, focused: ["a"] }));

    expect(cells.b3).toStrictEqual({ depth: 2, drift: -1, phase: "return" });
  });
});

describe("focusLook", () => {
  it("leaves rows alone without focus and keeps focused rows in front", () => {
    expect(focusLook(undefined, false)).toStrictEqual({
      opacity: 1,
      scale: 1,
      translateY: 0,
      delay: 0,
    });
    expect(focusLook({ depth: 0, drift: 0, phase: "dim" }, false).opacity).toBe(1);
  });

  it("recedes by depth: dimmer, smaller and drifting toward the focused rows", () => {
    expect(focusLook({ depth: 1, drift: 1, phase: "dim" }, false)).toStrictEqual({
      opacity: 0.5,
      scale: 0.988,
      translateY: 0.6,
      delay: 0,
    });
    expect(focusLook({ depth: 3, drift: -1, phase: "dim" }, false)).toStrictEqual({
      opacity: 0.35,
      scale: 0.964,
      translateY: -5.2,
      delay: 40,
    });
    expect(focusLook({ depth: 9, drift: 1, phase: "dim" }, false)).toStrictEqual({
      opacity: 0.25,
      scale: 0.94,
      translateY: 14.4,
      delay: 80,
    });
  });

  it("brings the farthest rows back first when focus clears", () => {
    expect(focusLook({ depth: 5, drift: 1, phase: "return" }, false).delay).toBe(0);
    expect(focusLook({ depth: 1, drift: 1, phase: "return" }, false)).toStrictEqual({
      opacity: 1,
      scale: 1,
      translateY: 0,
      delay: 80,
    });
  });

  it("only dims with Reduce Motion", () => {
    expect(focusLook({ depth: 4, drift: 1, phase: "dim" }, true)).toStrictEqual({
      opacity: FOCUS_REDUCED_OPACITY,
      scale: 1,
      translateY: 0,
      delay: 0,
    });
    expect(focusLook({ depth: 1, drift: 1, phase: "return" }, true).delay).toBe(0);
  });
});
