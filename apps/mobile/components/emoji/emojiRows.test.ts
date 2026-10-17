/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { PickerCell, PickerSection } from "./types";
import { EMOJI_COLUMNS, toEmojiRows } from "./emojiRows";

const custom = (id: string): PickerCell => ({
  kind: "custom",
  item: { id, name: id, aliases: [], teamId: null, uri: undefined },
});

const section = (overrides: Partial<PickerSection>): PickerSection => ({
  key: "custom:workspace",
  categoryId: "custom",
  title: "Acme",
  cells: [],
  ...overrides,
});

describe("toEmojiRows", () => {
  it("chunks a section into rows of eight cells under its header, with stable slots", () => {
    const cells = [
      ...Array.from({ length: EMOJI_COLUMNS + 1 }, (_, index) => custom(`e${index}`)),
      { kind: "add", source: { kind: "workspace" } } satisfies PickerCell,
    ];
    const rows = toEmojiRows([
      section({ cells, icon: { kind: "logo", id: "org", name: "Acme", uri: undefined } }),
    ]);

    expect(rows.map((row) => [row.type, row.key])).toEqual([
      ["header", "header-custom:workspace"],
      ["cells", "custom:workspace-0"],
      ["cells", "custom:workspace-1"],
    ]);
    expect(rows[0]).toMatchObject({ icon: { kind: "logo" }, title: "Acme" });

    const [, , last] = rows;
    const slots = last?.type === "cells" ? last.slots : [];

    expect(slots.map(({ slot, cell }) => [slot, cell.kind])).toEqual([
      [0, "custom"],
      [1, "add"],
    ]);
  });

  it("renders an empty label row for a section without cells that has one", () => {
    const rows = toEmojiRows([
      section({ key: "search", categoryId: "search", title: "Search", emptyLabel: "No results" }),
      section({ key: "quiet", categoryId: "people", title: "People" }),
    ]);

    expect(rows.map((row) => row.type)).toEqual(["header", "empty", "header"]);
  });
});
