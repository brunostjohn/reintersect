import type { BookmarkDragState, BookmarkRow } from "./types";
import { describe, expect, it } from "vitest";
import {
  beginBookmarkDrag,
  childrenCount,
  flattenTree,
  foldersOf,
  moveBookmarkIntent,
  moveToFolderIntent,
  previewBookmarkOrder,
  resolveBookmarkDrop,
  resolveBookmarkDropPosition,
  siblingsOf,
  trackBookmarkDragOver,
} from "./bookmarkTree";

const row = (overrides: Partial<BookmarkRow> & Pick<BookmarkRow, "id" | "position">) =>
  ({
    teamId: "team-1",
    parentId: null,
    kind: "link",
    name: overrides.id,
    href: `https://example.com/${overrides.id}`,
    emoji: null,
    addedByMemberId: null,
    createdAt: 0,
    updatedAt: 0,
    ...overrides,
  }) as BookmarkRow;

const folder = (id: string, position: string) => row({ id, position, kind: "folder", href: null });

const ROWS = [
  row({ id: "l1", position: "a0" }),
  folder("f1", "a1"),
  row({ id: "c1", position: "a0", parentId: "f1" }),
  row({ id: "c2", position: "a1", parentId: "f1" }),
  row({ id: "l2", position: "a2" }),
  folder("f2", "a3"),
];

const ids = (flat: ReadonlyArray<{ row: BookmarkRow; depth: number }>) =>
  flat.map(({ row: entry, depth }) => `${entry.id}:${depth}`);

const RECT = { top: 100, height: 40 };

describe("tree selectors", () => {
  it("returns siblings of a parent in input order", () => {
    expect(siblingsOf({ rows: ROWS, parentId: null }).map(({ id }) => id)).toEqual([
      "l1",
      "f1",
      "l2",
      "f2",
    ]);
    expect(siblingsOf({ rows: ROWS, parentId: "f1" }).map(({ id }) => id)).toEqual(["c1", "c2"]);
  });

  it("returns root folders in order", () => {
    expect(foldersOf(ROWS).map(({ id }) => id)).toEqual(["f1", "f2"]);
  });

  it("counts a folder's children", () => {
    expect(childrenCount({ rows: ROWS, folderId: "f1" })).toBe(2);
    expect(childrenCount({ rows: ROWS, folderId: "f2" })).toBe(0);
  });
});

describe("flattenTree", () => {
  it("hides children of collapsed folders", () => {
    expect(ids(flattenTree({ rows: ROWS, expanded: new Set() }))).toEqual([
      "l1:0",
      "f1:0",
      "l2:0",
      "f2:0",
    ]);
  });

  it("places children of expanded folders at depth 1 after the folder", () => {
    expect(ids(flattenTree({ rows: ROWS, expanded: new Set(["f1", "f2"]) }))).toEqual([
      "l1:0",
      "f1:0",
      "c1:1",
      "c2:1",
      "l2:0",
      "f2:0",
    ]);
  });
});

describe("resolveBookmarkDropPosition", () => {
  const base = {
    targetRect: RECT,
    targetKind: "folder" as const,
    draggedKind: "link" as const,
    dragInput: "pointer" as const,
    fallback: null,
  };

  it("nests a link in the middle half of a folder", () => {
    expect(resolveBookmarkDropPosition({ ...base, pointerY: 110 })).toBe("nest");
    expect(resolveBookmarkDropPosition({ ...base, pointerY: 130 })).toBe("nest");
  });

  it("uses before and after outside the nest zone", () => {
    expect(resolveBookmarkDropPosition({ ...base, pointerY: 105 })).toBe("before");
    expect(resolveBookmarkDropPosition({ ...base, pointerY: 135 })).toBe("after");
  });

  it("never nests onto a link target", () => {
    expect(resolveBookmarkDropPosition({ ...base, targetKind: "link", pointerY: 115 })).toBe(
      "before",
    );
    expect(resolveBookmarkDropPosition({ ...base, targetKind: "link", pointerY: 125 })).toBe(
      "after",
    );
  });

  it("never nests a dragged folder", () => {
    expect(resolveBookmarkDropPosition({ ...base, draggedKind: "folder", pointerY: 115 })).toBe(
      "before",
    );
  });

  it("never nests from keyboard input", () => {
    expect(resolveBookmarkDropPosition({ ...base, dragInput: "keyboard", pointerY: 125 })).toBe(
      "after",
    );
  });

  it("returns the fallback without a pointer", () => {
    expect(resolveBookmarkDropPosition({ ...base, pointerY: null, fallback: "after" })).toBe(
      "after",
    );
    expect(resolveBookmarkDropPosition({ ...base, pointerY: null })).toBeNull();
  });
});

describe("trackBookmarkDragOver", () => {
  const drag: BookmarkDragState = {
    draggedId: "l1",
    targetId: null,
    dropPosition: null,
    held: false,
    placement: null,
    placedAt: null,
  };
  const overF1 = (dropPosition: "before" | "after" | "nest", pointerY = 100, now = 1000) => ({
    rows: ROWS,
    pointerY,
    now,
    targetContainer: "f1",
    dropPosition,
    dragInput: "html5" as const,
  });

  it("begins a drag without a placement and keeps a continuing drag as is", () => {
    const fresh = beginBookmarkDrag(null, "l1");
    const tracked = { ...drag, targetId: "f1", dropPosition: "after" as const };

    expect(fresh).toEqual(drag);
    expect(beginBookmarkDrag(tracked, "l1")).toBe(tracked);
    expect(beginBookmarkDrag(tracked, "l2")).toEqual({ ...drag, draggedId: "l2" });
  });

  it("keeps the sibling placement while hovering a folder's nest band", () => {
    const after = trackBookmarkDragOver(drag, overF1("after"));
    const nest = trackBookmarkDragOver(after, overF1("nest"));
    const before = trackBookmarkDragOver(nest, {
      rows: ROWS,
      pointerY: 140,
      now: 2000,
      targetContainer: "l2",
      dropPosition: "before",
      dragInput: "html5",
    });

    expect(after?.placement).toEqual({ targetId: "f1", dropPosition: "after" });
    expect(nest).toEqual({
      ...drag,
      targetId: "f1",
      dropPosition: "nest",
      placement: { targetId: "f1", dropPosition: "after" },
      placedAt: { time: 1000, pointerY: 100 },
    });
    expect(before?.placement).toEqual({ targetId: "l2", dropPosition: "before" });
  });

  it("ignores missing drags, held drags, and missing targets", () => {
    const over = overF1("nest");

    expect(trackBookmarkDragOver(null, over)).toBeNull();
    expect(trackBookmarkDragOver({ ...drag, held: true }, over)).toEqual({ ...drag, held: true });
    expect(trackBookmarkDragOver(drag, { ...over, targetContainer: null })).toBe(drag);
    expect(trackBookmarkDragOver(drag, { ...over, dropPosition: null })).toBe(drag);
  });

  it("tracks a nest target", () => {
    expect(trackBookmarkDragOver(drag, overF1("nest"))).toEqual({
      ...drag,
      targetId: "f1",
      dropPosition: "nest",
    });
  });

  it("keeps the same state when the target is unchanged", () => {
    const tracked = { ...drag, targetId: "f1", dropPosition: "nest" as const };

    expect(trackBookmarkDragOver(tracked, overF1("nest"))).toBe(tracked);
  });

  it("ignores targets that cannot resolve to a move", () => {
    const folderDrag = { ...drag, draggedId: "f1", targetId: "l2", dropPosition: "after" as const };
    const lastChildDrag = { ...drag, draggedId: "c2" };

    expect(
      trackBookmarkDragOver(folderDrag, {
        rows: ROWS,
        pointerY: 100,
        now: 1000,
        targetContainer: "c1",
        dropPosition: "after",
        dragInput: "html5",
      }),
    ).toBe(folderDrag);
    expect(trackBookmarkDragOver(lastChildDrag, overF1("nest"))).toBe(lastChildDrag);
  });

  it("holds a fresh placement while the pointer is still and rows are settling", () => {
    const after = trackBookmarkDragOver(drag, overF1("after", 100, 1000));
    const l2 = (pointerY: number, now: number) => ({
      rows: ROWS,
      pointerY,
      now,
      targetContainer: "l2",
      dropPosition: "before" as const,
      dragInput: "html5" as const,
    });

    expect(trackBookmarkDragOver(after, l2(103, 1120))).toBe(after);
    expect(trackBookmarkDragOver(after, l2(112, 1120))?.placement).toEqual({
      targetId: "l2",
      dropPosition: "before",
    });
    expect(trackBookmarkDragOver(after, l2(103, 1400))?.placement).toEqual({
      targetId: "l2",
      dropPosition: "before",
    });
    expect(trackBookmarkDragOver(after, overF1("nest", 103, 1120))?.dropPosition).toBe("nest");
  });

  it("clears a keyboard target over the dragged row and ignores pointer self-hover", () => {
    const tracked = { ...drag, targetId: "f1", dropPosition: "before" as const };
    const self = {
      rows: ROWS,
      pointerY: 100,
      now: 1000,
      targetContainer: "l1",
      dropPosition: "after" as const,
    };

    expect(trackBookmarkDragOver(tracked, { ...self, dragInput: "keyboard" })).toEqual(drag);
    expect(trackBookmarkDragOver(tracked, { ...self, dragInput: "pointer" })).toBe(tracked);
    expect(trackBookmarkDragOver(drag, { ...self, dragInput: "keyboard" })).toBe(drag);
  });
});

describe("resolveBookmarkDrop", () => {
  it("rejects a missing target, missing position, or self target", () => {
    expect(
      resolveBookmarkDrop({ rows: ROWS, draggedId: "l1", targetId: null, dropPosition: "after" }),
    ).toBeNull();
    expect(
      resolveBookmarkDrop({ rows: ROWS, draggedId: "l1", targetId: "l2", dropPosition: null }),
    ).toBeNull();
    expect(
      resolveBookmarkDrop({ rows: ROWS, draggedId: "l1", targetId: "l1", dropPosition: "after" }),
    ).toBeNull();
    expect(
      resolveBookmarkDrop({ rows: ROWS, draggedId: "l1", targetId: "gone", dropPosition: "after" }),
    ).toBeNull();
  });

  it("nests a link at the end of a folder", () => {
    const intent = resolveBookmarkDrop({
      rows: ROWS,
      draggedId: "l1",
      targetId: "f1",
      dropPosition: "nest",
    });

    expect(intent).toMatchObject({ id: "l1", parentId: "f1", beforeId: "c2", afterId: null });
    expect(intent !== null && intent.position > "a1").toBe(true);
  });

  it("nests a link into an empty folder", () => {
    const intent = resolveBookmarkDrop({
      rows: ROWS,
      draggedId: "l1",
      targetId: "f2",
      dropPosition: "nest",
    });

    expect(intent).toMatchObject({ id: "l1", parentId: "f2", beforeId: null, afterId: null });
  });

  it("rejects nesting onto a link or re-nesting the last child", () => {
    expect(
      resolveBookmarkDrop({ rows: ROWS, draggedId: "l1", targetId: "l2", dropPosition: "nest" }),
    ).toBeNull();
    expect(
      resolveBookmarkDrop({ rows: ROWS, draggedId: "c2", targetId: "f1", dropPosition: "nest" }),
    ).toBeNull();
  });

  it("moves the first child to the end of its folder when nested again", () => {
    expect(
      resolveBookmarkDrop({ rows: ROWS, draggedId: "c1", targetId: "f1", dropPosition: "nest" }),
    ).toMatchObject({ id: "c1", parentId: "f1", beforeId: "c2", afterId: null });
  });

  it("reorders among root siblings", () => {
    const intent = resolveBookmarkDrop({
      rows: ROWS,
      draggedId: "l2",
      targetId: "f1",
      dropPosition: "before",
    });

    expect(intent).toMatchObject({ id: "l2", parentId: null, beforeId: "l1", afterId: "f1" });
    expect(intent !== null && intent.position > "a0" && intent.position < "a1").toBe(true);
  });

  it("moves a root link beside a child into that folder", () => {
    const intent = resolveBookmarkDrop({
      rows: ROWS,
      draggedId: "l1",
      targetId: "c1",
      dropPosition: "after",
    });

    expect(intent).toMatchObject({ id: "l1", parentId: "f1", beforeId: "c1", afterId: "c2" });
  });

  it("moves a child beside a root row out of its folder", () => {
    expect(
      resolveBookmarkDrop({ rows: ROWS, draggedId: "c1", targetId: "l2", dropPosition: "after" }),
    ).toMatchObject({ id: "c1", parentId: null, beforeId: "l2", afterId: "f2" });
  });

  it("keeps a dragged folder at the root and re-targets child rows to their folder", () => {
    expect(
      resolveBookmarkDrop({ rows: ROWS, draggedId: "f2", targetId: "c2", dropPosition: "before" }),
    ).toMatchObject({ id: "f2", parentId: null, beforeId: "l1", afterId: "f1" });
  });

  it("rejects a folder dropped on its own child or nested", () => {
    expect(
      resolveBookmarkDrop({ rows: ROWS, draggedId: "f1", targetId: "c1", dropPosition: "after" }),
    ).toBeNull();
    expect(
      resolveBookmarkDrop({ rows: ROWS, draggedId: "f1", targetId: "f2", dropPosition: "nest" }),
    ).toBeNull();
  });
});

describe("previewBookmarkOrder", () => {
  const expanded = new Set(["f1"]);

  it("returns the original list without an intent or for nest drops", () => {
    const original = ids(flattenTree({ rows: ROWS, expanded }));

    expect(
      ids(
        previewBookmarkOrder({
          rows: ROWS,
          draggedId: "l1",
          targetId: null,
          dropPosition: null,
          expanded,
        }),
      ),
    ).toEqual(original);
    expect(
      ids(
        previewBookmarkOrder({
          rows: ROWS,
          draggedId: "l1",
          targetId: "f1",
          dropPosition: "nest",
          expanded,
        }),
      ),
    ).toEqual(original);
  });

  it("hides a link moved into a collapsed folder", () => {
    expect(
      ids(
        previewBookmarkOrder({
          rows: ROWS,
          draggedId: "l2",
          targetId: "c2",
          dropPosition: "after",
          expanded: new Set(),
        }),
      ),
    ).toEqual(["l1:0", "f1:0", "f2:0"]);
  });

  it("moves a link into an expanded folder in the preview", () => {
    expect(
      ids(
        previewBookmarkOrder({
          rows: ROWS,
          draggedId: "l2",
          targetId: "c1",
          dropPosition: "after",
          expanded,
        }),
      ),
    ).toEqual(["l1:0", "f1:0", "c1:1", "l2:1", "c2:1", "f2:0"]);
  });

  it("moves a folder with its children", () => {
    expect(
      ids(
        previewBookmarkOrder({
          rows: ROWS,
          draggedId: "f1",
          targetId: "f2",
          dropPosition: "after",
          expanded,
        }),
      ),
    ).toEqual(["l1:0", "l2:0", "f2:0", "f1:0", "c1:1", "c2:1"]);
  });

  it("keeps the order for a no-op reorder", () => {
    const preview = previewBookmarkOrder({
      rows: ROWS,
      draggedId: "f1",
      targetId: "l1",
      dropPosition: "after",
      expanded,
    });

    expect(ids(preview)).toEqual(ids(flattenTree({ rows: ROWS, expanded })));
  });
});

describe("moveBookmarkIntent", () => {
  it("moves among root siblings", () => {
    expect(moveBookmarkIntent({ rows: ROWS, id: "l2", direction: "up" })).toMatchObject({
      id: "l2",
      parentId: null,
      beforeId: "l1",
      afterId: "f1",
    });
  });

  it("moves among folder children and keeps the parent", () => {
    expect(moveBookmarkIntent({ rows: ROWS, id: "c1", direction: "down" })).toMatchObject({
      id: "c1",
      parentId: "f1",
      beforeId: "c2",
      afterId: null,
    });
  });

  it("returns null at the edges or for unknown rows", () => {
    expect(moveBookmarkIntent({ rows: ROWS, id: "l1", direction: "up" })).toBeNull();
    expect(moveBookmarkIntent({ rows: ROWS, id: "c2", direction: "down" })).toBeNull();
    expect(moveBookmarkIntent({ rows: ROWS, id: "gone", direction: "up" })).toBeNull();
  });
});

describe("moveToFolderIntent", () => {
  it("appends a root link to a folder", () => {
    const intent = moveToFolderIntent({ rows: ROWS, id: "l1", folderId: "f1" });

    expect(intent).toMatchObject({ id: "l1", parentId: "f1", beforeId: "c2", afterId: null });
    expect(intent !== null && intent.position > "a1").toBe(true);
  });

  it("appends a child back to the root", () => {
    expect(moveToFolderIntent({ rows: ROWS, id: "c1", folderId: null })).toMatchObject({
      id: "c1",
      parentId: null,
      beforeId: "f2",
      afterId: null,
    });
  });

  it("appends to an empty folder", () => {
    expect(moveToFolderIntent({ rows: ROWS, id: "c1", folderId: "f2" })).toMatchObject({
      parentId: "f2",
      beforeId: null,
    });
  });

  it("rejects no-op moves, non-folder targets, folders, and unknown rows", () => {
    expect(moveToFolderIntent({ rows: ROWS, id: "c1", folderId: "f1" })).toBeNull();
    expect(moveToFolderIntent({ rows: ROWS, id: "l1", folderId: null })).toBeNull();
    expect(moveToFolderIntent({ rows: ROWS, id: "l1", folderId: "l2" })).toBeNull();
    expect(moveToFolderIntent({ rows: ROWS, id: "f2", folderId: "f1" })).toBeNull();
    expect(moveToFolderIntent({ rows: ROWS, id: "gone", folderId: "f1" })).toBeNull();
  });
});
