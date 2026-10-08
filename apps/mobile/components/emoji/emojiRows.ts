import type { EmojiCellItem, HeaderItem, PickerItem } from "@/hooks/useEmojiSections";
import type { Emoji } from "@/lib/emoji/types";
import { Array } from "effect";

export const EMOJI_COLUMNS = 8;
export const EMOJI_HEADER_HEIGHT = 36;

export type EmojiRow =
  | HeaderItem
  | { type: "emoji"; key: string; categoryId: string; emoji: ReadonlyArray<Emoji> };

const sectionRows = (section: ReadonlyArray<PickerItem>): EmojiRow[] => {
  const headers = section.filter((item): item is HeaderItem => item.type === "header");
  const cells = section.filter((item): item is EmojiCellItem => item.type === "emoji");
  const emojiRows = Array.chunksOf(cells, EMOJI_COLUMNS).map(
    (chunk): EmojiRow => ({
      categoryId: chunk[0].categoryId,
      emoji: chunk.map((cell) => cell.emoji),
      key: chunk[0].key,
      type: "emoji",
    }),
  );
  return [...headers, ...emojiRows];
};

export const toEmojiRows = (items: ReadonlyArray<PickerItem>): EmojiRow[] =>
  Array.isNonEmptyReadonlyArray(items)
    ? Array.groupWith(items, (left, right) => left.categoryId === right.categoryId).flatMap(
        sectionRows,
      )
    : [];

export const rowHeight = (row: EmojiRow, cellSize: number) =>
  row.type === "header" ? EMOJI_HEADER_HEIGHT : cellSize;

export const rowOffsets = (rows: ReadonlyArray<EmojiRow>, cellSize: number) =>
  Array.scan(rows, 0, (offset, row) => offset + rowHeight(row, cellSize));
