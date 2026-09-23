import { describe, expect, it } from "vitest";
import { moveIntent, previewOrder, resolveDrop } from "./sortable";

const items = [
  { id: "first", position: "a1" },
  { id: "second", position: "a2" },
  { id: "third", position: "a3" },
];

describe("resolveDrop", () => {
  it("moves a row before its target with the surrounding neighbours", () => {
    const drop = resolveDrop({
      items,
      draggedId: "third",
      targetId: "second",
      dropPosition: "before",
    });

    expect(drop).toMatchObject({ id: "third", beforeId: "first", afterId: "second" });
    expect(drop !== null && drop.position > "a1" && drop.position < "a2").toBe(true);
  });

  it("moves a row after the last remaining item to the tail", () => {
    const drop = resolveDrop({
      items,
      draggedId: "first",
      targetId: "third",
      dropPosition: "after",
    });

    expect(drop).toMatchObject({ id: "first", beforeId: "third", afterId: null });
    expect(drop !== null && drop.position > "a3").toBe(true);
  });

  it("moves a row to the head of the list", () => {
    const drop = resolveDrop({
      items,
      draggedId: "third",
      targetId: "first",
      dropPosition: "before",
    });

    expect(drop).toMatchObject({ id: "third", beforeId: null, afterId: "first" });
    expect(drop !== null && drop.position < "a1").toBe(true);
  });

  it("ignores drops onto the dragged row itself", () => {
    expect(
      resolveDrop({ items, draggedId: "second", targetId: "second", dropPosition: "before" }),
    ).toBe(null);
  });

  it("ignores drops without a resolved position or target", () => {
    expect(resolveDrop({ items, draggedId: "first", targetId: "second", dropPosition: null })).toBe(
      null,
    );
    expect(resolveDrop({ items, draggedId: "first", targetId: null, dropPosition: "after" })).toBe(
      null,
    );
    expect(
      resolveDrop({ items, draggedId: "first", targetId: "missing", dropPosition: "after" }),
    ).toBe(null);
  });

  it("refuses a drop between out-of-order neighbours", () => {
    const drop = resolveDrop({
      items: [
        { id: "first", position: "a9" },
        { id: "second", position: "a1" },
        { id: "third", position: "a5" },
      ],
      draggedId: "third",
      targetId: "second",
      dropPosition: "before",
    });

    expect(drop).toBe(null);
  });
});

describe("previewOrder", () => {
  const ids = (rows: ReadonlyArray<{ readonly id: string }>) => rows.map(({ id }) => id);

  it("returns the input reference when nothing can move", () => {
    expect(previewOrder({ items, draggedId: "first", targetId: null, dropPosition: "after" })).toBe(
      items,
    );
    expect(
      previewOrder({ items, draggedId: "first", targetId: "second", dropPosition: null }),
    ).toBe(items);
    expect(
      previewOrder({ items, draggedId: "second", targetId: "second", dropPosition: "before" }),
    ).toBe(items);
    expect(
      previewOrder({ items, draggedId: "first", targetId: "missing", dropPosition: "after" }),
    ).toBe(items);
    expect(
      previewOrder({ items, draggedId: "missing", targetId: "first", dropPosition: "after" }),
    ).toBe(items);
  });

  it("returns the input reference when the preview would not change the order", () => {
    expect(
      previewOrder({ items, draggedId: "first", targetId: "second", dropPosition: "before" }),
    ).toBe(items);
    expect(
      previewOrder({ items, draggedId: "second", targetId: "first", dropPosition: "after" }),
    ).toBe(items);
  });

  it("moves a row down", () => {
    expect(
      ids(previewOrder({ items, draggedId: "first", targetId: "second", dropPosition: "after" })),
    ).toEqual(["second", "first", "third"]);
    expect(
      ids(previewOrder({ items, draggedId: "first", targetId: "third", dropPosition: "after" })),
    ).toEqual(["second", "third", "first"]);
  });

  it("moves a row up", () => {
    expect(
      ids(previewOrder({ items, draggedId: "third", targetId: "first", dropPosition: "before" })),
    ).toEqual(["third", "first", "second"]);
    expect(
      ids(
        previewOrder({
          items,
          draggedId: "third",
          targetId: "second",
          dropPosition: "before",
        }),
      ),
    ).toEqual(["first", "third", "second"]);
  });

  it("keeps the input untouched", () => {
    const snapshot = [...items];

    previewOrder({ items, draggedId: "third", targetId: "first", dropPosition: "before" });

    expect(items).toEqual(snapshot);
  });

  const moves = items.flatMap((dragged) =>
    items.flatMap((target) =>
      (["before", "after"] as const).map((dropPosition) => ({
        items,
        draggedId: dragged.id,
        targetId: target.id,
        dropPosition,
      })),
    ),
  );

  it.each(moves)("previews the neighbours of $draggedId $dropPosition $targetId", (options) => {
    const intent = resolveDrop(options);

    if (intent === null) return;

    const preview = previewOrder(options);
    const index = preview.findIndex(({ id }) => id === options.draggedId);

    expect({
      beforeId: preview[index - 1]?.id ?? null,
      afterId: preview[index + 1]?.id ?? null,
    }).toEqual({ beforeId: intent.beforeId, afterId: intent.afterId });
  });
});

describe("moveIntent", () => {
  it("swaps a row with its previous neighbour", () => {
    const intent = moveIntent({ items, id: "second", direction: "before" });

    expect(intent).toMatchObject({ id: "second", beforeId: null, afterId: "first" });
    expect(intent !== null && intent.position < "a1").toBe(true);
  });

  it("swaps a row with its next neighbour", () => {
    const intent = moveIntent({ items, id: "second", direction: "after" });

    expect(intent).toMatchObject({ id: "second", beforeId: "third", afterId: null });
    expect(intent !== null && intent.position > "a3").toBe(true);
  });

  it("refuses to move past either edge", () => {
    expect(moveIntent({ items, id: "first", direction: "before" })).toBe(null);
    expect(moveIntent({ items, id: "third", direction: "after" })).toBe(null);
  });

  it("refuses an unknown row", () => {
    expect(moveIntent({ items, id: "missing", direction: "after" })).toBe(null);
  });
});
