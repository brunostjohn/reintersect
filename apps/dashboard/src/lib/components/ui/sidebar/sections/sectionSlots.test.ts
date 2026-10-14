import type { SectionDragPreview } from "./sectionSlots.ts";
import { describe, expect, it } from "vitest";
import { neighbourPlacement, previewMove, sameSectionOrder } from "./sectionSlots.ts";

const order = ["favourites", "circles", "external", "agents", "people"] as const;

describe("previewMove", () => {
  it("opens the slot before or after the hovered section", () => {
    const start = { key: "people", order } as const;

    expect(previewMove({ preview: start, target: "circles", edge: "top" }).order).toEqual([
      "favourites",
      "people",
      "circles",
      "external",
      "agents",
    ]);
    expect(previewMove({ preview: start, target: "circles", edge: "bottom" }).order).toEqual([
      "favourites",
      "circles",
      "people",
      "external",
      "agents",
    ]);
  });

  it("keeps the same preview while the pointer is over the slot or a neighbour's near edge", () => {
    const start = { key: "circles", order } as const;

    expect(previewMove({ preview: start, target: "circles", edge: "top" })).toBe(start);
    expect(previewMove({ preview: start, target: "external", edge: "top" })).toBe(start);
    expect(previewMove({ preview: start, target: "favourites", edge: "bottom" })).toBe(start);
  });

  it("walks the slot down the list and back to where it started", () => {
    const targets = ["circles", "external", "agents", "people"] as const;
    const down = targets.reduce<SectionDragPreview>(
      (preview, target) => previewMove({ preview, target, edge: "bottom" }),
      { key: "favourites", order },
    );

    expect(down.order).toEqual(["circles", "external", "agents", "people", "favourites"]);

    const back = previewMove({ preview: down, target: "circles", edge: "top" });

    expect(sameSectionOrder(back.order, order)).toBe(true);
  });
});

describe("neighbourPlacement", () => {
  const visible = ["favourites", "circles", "agents", "people"] as const;

  it("moves past the visible neighbour in the asked direction", () => {
    expect(neighbourPlacement({ visible, key: "agents", direction: "up" })).toEqual({
      anchor: "circles",
      edge: "before",
    });
    expect(neighbourPlacement({ visible, key: "circles", direction: "down" })).toEqual({
      anchor: "agents",
      edge: "after",
    });
  });

  it("refuses to move past either end", () => {
    expect(neighbourPlacement({ visible, key: "favourites", direction: "up" })).toBeNull();
    expect(neighbourPlacement({ visible, key: "people", direction: "down" })).toBeNull();
    expect(neighbourPlacement({ visible, key: "external", direction: "down" })).toBeNull();
  });
});
