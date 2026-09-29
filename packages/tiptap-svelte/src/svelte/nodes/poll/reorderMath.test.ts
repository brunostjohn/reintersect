import { describe, expect, it } from "vitest";
import { clampOffset, moveItem, reorderTarget, siblingShift, slotOffset } from "./reorderMath";

const rows = [
  { top: 0, bottom: 40 },
  { top: 46, bottom: 86 },
  { top: 92, bottom: 132 },
  { top: 138, bottom: 178 },
];

describe("poll option reorder geometry", () => {
  it("keeps the dragged row inside the list", () => {
    expect(clampOffset({ rows, index: 1, offset: -200 })).toBe(-46);
    expect(clampOffset({ rows, index: 1, offset: 200 })).toBe(92);
    expect(clampOffset({ rows, index: 1, offset: 10 })).toBe(10);
  });

  it("moves past a sibling once the dragged centre crosses its midpoint", () => {
    expect(reorderTarget({ rows, index: 0, offset: 20 })).toBe(0);
    expect(reorderTarget({ rows, index: 0, offset: 47 })).toBe(1);
    expect(reorderTarget({ rows, index: 0, offset: 138 })).toBe(3);
    expect(reorderTarget({ rows, index: 3, offset: -93 })).toBe(1);
    expect(reorderTarget({ rows, index: 2, offset: 0 })).toBe(2);
  });

  it("slides only the siblings between the origin and the target by one slot", () => {
    const down = [0, 1, 2, 3].map((sibling) =>
      siblingShift({ rows, index: 0, target: 2, sibling }),
    );
    const up = [0, 1, 2, 3].map((sibling) => siblingShift({ rows, index: 3, target: 1, sibling }));

    expect(down).toEqual([0, -46, -46, 0]);
    expect(up).toEqual([0, 46, 46, 0]);
  });

  it("settles the dragged row exactly into the target slot", () => {
    expect(slotOffset({ rows, index: 0, target: 2 })).toBe(92);
    expect(slotOffset({ rows, index: 3, target: 1 })).toBe(-92);
    expect(slotOffset({ rows, index: 1, target: 1 })).toBe(0);
  });

  it("moves one item without disturbing the others", () => {
    expect(moveItem({ items: ["a", "b", "c", "d"], from: 0, to: 2 })).toEqual(["b", "c", "a", "d"]);
    expect(moveItem({ items: ["a", "b", "c", "d"], from: 3, to: 0 })).toEqual(["d", "a", "b", "c"]);
    expect(moveItem({ items: ["a", "b"], from: 1, to: 1 })).toEqual(["a", "b"]);
  });
});
