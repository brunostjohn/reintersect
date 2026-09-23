import { describe, expect, it } from "vitest";
import { previewTabs, resolveTabDrop } from "./panelTabOrder";

const tabs = [
  { id: "one", position: "a1" },
  { id: "two", position: "a2" },
  { id: "three", position: "a3" },
  { id: "four", position: "a4" },
];

const ids = (rows: ReadonlyArray<{ readonly id: string }>) => rows.map(({ id }) => id);

describe("previewTabs", () => {
  it("slides the dragged tab right past two tabs and back again", () => {
    const pastOne = previewTabs({ tabs, draggedId: "one", targetId: "two", edge: "right" });
    const pastTwo = previewTabs({
      tabs: pastOne,
      draggedId: "one",
      targetId: "three",
      edge: "right",
    });
    const back = previewTabs({ tabs: pastTwo, draggedId: "one", targetId: "two", edge: "left" });

    expect(ids(pastOne)).toStrictEqual(["two", "one", "three", "four"]);
    expect(ids(pastTwo)).toStrictEqual(["two", "three", "one", "four"]);
    expect(ids(back)).toStrictEqual(["one", "two", "three", "four"]);
  });

  it("returns the same order when the hovered edge keeps the placeholder in place", () => {
    const preview = previewTabs({ tabs, draggedId: "one", targetId: "three", edge: "left" });

    expect(previewTabs({ tabs: preview, draggedId: "one", targetId: "two", edge: "right" })).toBe(
      preview,
    );
    expect(previewTabs({ tabs, draggedId: "two", targetId: "three", edge: "left" })).toBe(tabs);
    expect(previewTabs({ tabs, draggedId: "two", targetId: "two", edge: "right" })).toBe(tabs);
  });

  it("commits the order the preview shows", () => {
    const preview = previewTabs({ tabs, draggedId: "four", targetId: "two", edge: "left" });
    const intent = resolveTabDrop({ tabs, sourceId: "four", targetId: "two", edge: "left" });

    expect(ids(preview)).toStrictEqual(["one", "four", "two", "three"]);
    expect(intent).toMatchObject({ id: "four", beforeId: "one", afterId: "two" });
    expect(intent !== null && intent.position > "a1" && intent.position < "a2").toBe(true);
  });
});

describe("resolveTabDrop", () => {
  it("moves a tab onto the left edge of a later tab", () => {
    const intent = resolveTabDrop({ tabs, sourceId: "one", targetId: "three", edge: "left" });

    expect(intent).toMatchObject({ id: "one", beforeId: "two", afterId: "three" });
    expect(intent !== null && intent.position > "a2" && intent.position < "a3").toBe(true);
  });

  it("moves a tab onto the right edge of an earlier tab", () => {
    const intent = resolveTabDrop({ tabs, sourceId: "four", targetId: "one", edge: "right" });

    expect(intent).toMatchObject({ id: "four", beforeId: "one", afterId: "two" });
    expect(intent !== null && intent.position > "a1" && intent.position < "a2").toBe(true);
  });

  it("swaps with the right neighbour when dropped on its right edge", () => {
    expect(
      resolveTabDrop({ tabs, sourceId: "two", targetId: "three", edge: "right" }),
    ).toMatchObject({ id: "two", beforeId: "three", afterId: "four" });
  });

  it("swaps with the left neighbour when dropped on its left edge", () => {
    expect(
      resolveTabDrop({ tabs, sourceId: "three", targetId: "two", edge: "left" }),
    ).toMatchObject({ id: "three", beforeId: "one", afterId: "two" });
  });

  it("ignores drops that leave the order unchanged", () => {
    expect(resolveTabDrop({ tabs, sourceId: "two", targetId: "three", edge: "left" })).toBe(null);
    expect(resolveTabDrop({ tabs, sourceId: "three", targetId: "two", edge: "right" })).toBe(null);
    expect(resolveTabDrop({ tabs, sourceId: "two", targetId: "two", edge: "left" })).toBe(null);
    expect(resolveTabDrop({ tabs, sourceId: "two", targetId: "two", edge: "right" })).toBe(null);
  });

  it("moves to the very start and the very end", () => {
    const first = resolveTabDrop({ tabs, sourceId: "three", targetId: "one", edge: "left" });
    const last = resolveTabDrop({ tabs, sourceId: "two", targetId: "four", edge: "right" });

    expect(first).toMatchObject({ id: "three", beforeId: null, afterId: "one" });
    expect(first !== null && first.position < "a1").toBe(true);
    expect(last).toMatchObject({ id: "two", beforeId: "four", afterId: null });
    expect(last !== null && last.position > "a4").toBe(true);
  });

  it("ignores unknown tabs", () => {
    expect(resolveTabDrop({ tabs, sourceId: "missing", targetId: "one", edge: "left" })).toBe(null);
    expect(resolveTabDrop({ tabs, sourceId: "one", targetId: "missing", edge: "left" })).toBe(null);
  });
});
