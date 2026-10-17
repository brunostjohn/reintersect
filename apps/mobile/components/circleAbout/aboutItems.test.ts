/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { CircleAboutItemsInput } from "./aboutItems";
import { ABOUT_LIST_BOTTOM_PADDING, aboutListEstimate, circleAboutItems } from "./aboutItems";

const bookmark = (id: string) => ({ id });
const member = (id: string) => ({ id });

const input = (
  overrides: Partial<CircleAboutItemsInput<{ id: string }, { id: string }>> = {},
): CircleAboutItemsInput<{ id: string }, { id: string }> => ({
  bookmarks: { settled: true, tree: [], canAdd: false },
  members: { rows: [], seeAll: false, canAdd: false },
  connection: false,
  settings: false,
  ...overrides,
});

const kinds = (items: ReadonlyArray<{ kind: string }>) => items.map((item) => item.kind);

describe("circleAboutItems", () => {
  it("always opens with the banner, identity and both section headers", () => {
    expect(
      kinds(circleAboutItems(input({ bookmarks: { settled: false, tree: [], canAdd: true } }))),
    ).toEqual(["banner", "identity", "header", "header"]);
  });

  it("shows the empty line and the add row once bookmarks settle empty", () => {
    expect(
      kinds(circleAboutItems(input({ bookmarks: { settled: true, tree: [], canAdd: true } }))),
    ).toEqual(["banner", "identity", "header", "bookmarksEmpty", "bookmarkAdd", "header"]);
  });

  it("lists tree rows with their depth and spaces only the first from the header", () => {
    const items = circleAboutItems(
      input({
        bookmarks: {
          settled: true,
          tree: [
            { row: bookmark("folder"), depth: 0 },
            { row: bookmark("child"), depth: 1 },
          ],
          canAdd: false,
        },
      }),
    );
    const rows = items.flatMap((item) => (item.kind === "bookmark" ? [item] : []));

    expect(rows.map(({ key, depth, spacing }) => ({ key, depth, spacing }))).toEqual([
      { key: "bookmark:folder", depth: 0, spacing: "inner" },
      { key: "bookmark:child", depth: 1, spacing: "none" },
    ]);
  });

  it("follows members with see all and add, then connection and settings as sections", () => {
    const items = circleAboutItems(
      input({
        members: { rows: [member("a"), member("b")], seeAll: true, canAdd: true },
        connection: true,
        settings: true,
      }),
    );

    expect(kinds(items).slice(3)).toEqual([
      "bookmarksEmpty",
      "header",
      "member",
      "member",
      "membersSeeAll",
      "membersAdd",
      "connection",
      "settings",
    ]);
    expect(items.slice(-2).map((item) => item.spacing)).toEqual(["section", "section"]);
  });

  it("keeps every key unique", () => {
    const items = circleAboutItems(
      input({
        bookmarks: { settled: true, tree: [{ row: bookmark("a"), depth: 0 }], canAdd: true },
        members: { rows: [member("a")], seeAll: true, canAdd: true },
        connection: true,
        settings: true,
      }),
    );

    expect(new Set(items.map((item) => item.key)).size).toBe(items.length);
  });
});

describe("aboutListEstimate", () => {
  it("adds the bottom padding to the item heights and spacing", () => {
    const items = circleAboutItems(
      input({ bookmarks: { settled: false, tree: [], canAdd: false } }),
    );

    expect(aboutListEstimate(items)).toBeGreaterThan(ABOUT_LIST_BOTTOM_PADDING);
    expect(aboutListEstimate([])).toBe(ABOUT_LIST_BOTTOM_PADDING);
  });
});
