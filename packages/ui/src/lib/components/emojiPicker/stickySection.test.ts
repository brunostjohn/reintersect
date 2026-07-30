import type { PickerRow } from "#lib/components/emojiPicker/emojiPickerRows.js";
import { describe, expect, it } from "vitest";
import { getStickySection } from "#lib/components/emojiPicker/stickySection.js";

const rows: PickerRow[] = [
  { type: "header", key: "header-people", sectionId: "people", label: "People" },
  {
    type: "emoji",
    key: "people-0",
    sectionId: "people",
    emojis: [],
  },
  { type: "header", key: "header-nature", sectionId: "nature", label: "Nature" },
];

const getItemOffset = (index: number) => [0, 32, 70][index] ?? 0;

describe("sticky section", () => {
  it("returns the active header before the next section handoff", () => {
    expect(
      getStickySection({
        getItemOffset,
        headerRowIndexes: [0, 2],
        rows,
        scrollOffset: 20,
      }),
    ).toStrictEqual({
      incoming: null,
      label: "People",
      pushOffset: 0,
      sectionId: "people",
    });
  });

  it("returns incoming header state during handoff", () => {
    expect(
      getStickySection({
        getItemOffset,
        headerRowIndexes: [0, 2],
        rows,
        scrollOffset: 40,
      }),
    ).toStrictEqual({
      incoming: { label: "Nature", offset: 30 },
      label: "People",
      pushOffset: -2,
      sectionId: "people",
    });
  });
});
