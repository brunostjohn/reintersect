import type { EmojiRow, PickerSection } from "./types";
import { Array } from "effect";

export const EMOJI_COLUMNS = 8;

const bodyRows = (section: PickerSection): EmojiRow[] => {
  if (section.cells.length > 0) {
    return Array.map(
      Array.chunksOf(section.cells, EMOJI_COLUMNS),
      (cells, index): EmojiRow => ({
        type: "cells",
        key: `${section.key}-${index}`,
        categoryId: section.categoryId,
        slots: Array.map(cells, (cell, slot) => ({ slot, cell })),
      }),
    );
  }

  if (section.emptyLabel === undefined) return [];

  return [
    {
      type: "empty",
      key: `empty-${section.key}`,
      categoryId: section.categoryId,
      label: section.emptyLabel,
    },
  ];
};

export const toEmojiRows = (sections: ReadonlyArray<PickerSection>) =>
  Array.flatMap(sections, (section): EmojiRow[] => [
    {
      type: "header",
      key: `header-${section.key}`,
      categoryId: section.categoryId,
      title: section.title,
      ...(section.icon === undefined ? {} : { icon: section.icon }),
    },
    ...bodyRows(section),
  ]);
