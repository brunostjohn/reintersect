import type { DragState } from "./dragState";
import { describe, expect, it } from "vitest";
import { beginDrag, endDrag, holdDrag, trackDragOver } from "./dragState";

const idle: DragState = {
  draggedId: "second",
  targetId: null,
  dropPosition: null,
  held: false,
};
const aimed: DragState = { ...idle, targetId: "third", dropPosition: "after" };
const held: DragState = { ...aimed, held: true };

describe("beginDrag", () => {
  it("starts a fresh drag", () => {
    expect(beginDrag(null, "second")).toEqual(idle);
  });

  it("keeps the same drag when the library fires start twice", () => {
    expect(beginDrag(aimed, "second")).toBe(aimed);
  });

  it("replaces a held drag and a drag of another row", () => {
    expect(beginDrag(held, "second")).toEqual(idle);
    expect(beginDrag(aimed, "first")).toEqual({ ...idle, draggedId: "first" });
  });
});

describe("trackDragOver", () => {
  const over = { targetContainer: "third", dropPosition: "after", dragInput: "pointer" } as const;

  it("ignores over events without an active drag", () => {
    expect(trackDragOver(null, over)).toBe(null);
  });

  it("ignores over events while the drop is held", () => {
    expect(trackDragOver(held, over)).toBe(held);
  });

  it("ignores over events without a target or position", () => {
    expect(trackDragOver(idle, { ...over, targetContainer: null })).toBe(idle);
    expect(trackDragOver(idle, { ...over, dropPosition: null })).toBe(idle);
  });

  it("aims at a new target", () => {
    expect(trackDragOver(idle, over)).toEqual(aimed);
    expect(trackDragOver(aimed, { ...over, dropPosition: "before" })).toEqual({
      ...aimed,
      dropPosition: "before",
    });
  });

  it("keeps the same drag when the intent is unchanged", () => {
    expect(trackDragOver(aimed, over)).toBe(aimed);
  });

  it("keeps the last intent when the pointer hovers the dragged row", () => {
    const source = { ...over, targetContainer: "second" };

    expect(trackDragOver(aimed, source)).toBe(aimed);
    expect(trackDragOver(aimed, { ...source, dragInput: "html5" })).toBe(aimed);
    expect(trackDragOver(aimed, { ...source, dragInput: null })).toBe(aimed);
  });

  it("resets the intent when the keyboard returns to the dragged row", () => {
    const source = { ...over, targetContainer: "second", dragInput: "keyboard" } as const;

    expect(trackDragOver(aimed, source)).toEqual(idle);
    expect(trackDragOver(idle, source)).toBe(idle);
  });
});

describe("holdDrag", () => {
  it("holds the drag while the reorder is pending", () => {
    expect(holdDrag(aimed, true)).toEqual(held);
  });

  it("clears the drag when nothing is pending", () => {
    expect(holdDrag(aimed, false)).toBe(null);
  });
});

describe("endDrag", () => {
  it("keeps a held drag", () => {
    expect(endDrag(held)).toBe(held);
  });

  it("clears an unheld drag", () => {
    expect(endDrag(aimed)).toBe(null);
    expect(endDrag(null)).toBe(null);
  });
});
