/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { AboutBookmarkMenuOptions } from "./aboutBookmarkMenu";
import { aboutBookmarkMenuItems } from "./aboutBookmarkMenu";

interface Row {
  readonly id: string;
  readonly kind: "link" | "folder";
  readonly name: string;
  readonly href: string | null;
  readonly parentId: string | null;
}

const LINK: Row = {
  id: "docs",
  kind: "link",
  name: "Docs",
  href: "https://docs.test",
  parentId: null,
};
const FOLDER: Row = { id: "design", kind: "folder", name: "Design", href: null, parentId: null };

const options = (
  overrides: Partial<AboutBookmarkMenuOptions<Row>>,
): AboutBookmarkMenuOptions<Row> => ({
  row: LINK,
  canManage: true,
  canCopy: true,
  folders: [FOLDER],
  canMoveUp: false,
  canMoveDown: true,
  onCopy: jest.fn(),
  onEdit: jest.fn(),
  onMove: jest.fn(),
  onMoveToFolder: jest.fn(),
  onRemove: jest.fn(),
  ...overrides,
});

const labels = (items: ReturnType<typeof aboutBookmarkMenuItems>) =>
  items.flatMap((item) =>
    item.inline ? (item.submenu ?? []).map(({ label }) => label) : [item.label],
  );

describe("aboutBookmarkMenuItems", () => {
  it("gives a manager every link action like the web row menu", () => {
    const items = aboutBookmarkMenuItems(options({}));

    expect(labels(items)).toEqual([
      "Copy link",
      "Edit",
      "Move up",
      "Move down",
      "Move to folder",
      "Remove bookmark",
    ]);
    expect(items.find(({ label }) => label === "Move up")?.disabled).toBe(true);
    expect(items.at(-1)?.submenu?.[0]?.destructive).toBe(true);
  });

  it("deletes a folder instead of removing it and never moves it into a folder", () => {
    expect(labels(aboutBookmarkMenuItems(options({ row: FOLDER })))).toEqual([
      "Edit",
      "Move up",
      "Move down",
      "Delete folder",
    ]);
  });

  it("leaves members with only Copy link, and nothing when the clipboard is missing", () => {
    expect(labels(aboutBookmarkMenuItems(options({ canManage: false })))).toEqual(["Copy link"]);
    expect(aboutBookmarkMenuItems(options({ canManage: false, canCopy: false }))).toEqual([]);
  });

  it("moves a link out of its folder or into another one", () => {
    const onMoveToFolder = jest.fn();
    const nested = { ...LINK, parentId: FOLDER.id };
    const move = aboutBookmarkMenuItems(options({ row: nested, onMoveToFolder })).find(
      ({ label }) => label === "Move to folder",
    );

    expect(move?.submenu?.map(({ label, checked }) => [label, checked])).toEqual([
      ["No folder", false],
      ["Design", true],
    ]);
    move?.submenu?.[0]?.onPress?.();
    expect(onMoveToFolder).toHaveBeenCalledWith(nested, null);
  });
});
