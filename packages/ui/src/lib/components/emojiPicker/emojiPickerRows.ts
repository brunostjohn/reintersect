import type {
  Category,
  Emoji,
  EmojiCategory,
  EmojiMartData,
} from "#lib/components/emojiPicker/types.js";
import { Array, pipe } from "effect";
import { getEmojiCategoryPrettyName } from "#lib/components/emojiPicker/utils.js";

export const SECTION_HEADER_HEIGHT = 32;
export const DEFAULT_COLUMN_COUNT = 9;
export const COMPACT_COLUMN_COUNT = 8;
export const COMPACT_PICKER_WIDTH = 396;

export type PickerSectionId = EmojiCategory | "recent" | "search";

export interface HeaderRow {
  type: "header";
  key: string;
  sectionId: PickerSectionId;
  label: string;
}

export interface EmojiRow {
  type: "emoji";
  key: string;
  sectionId: PickerSectionId;
  emojis: Emoji[];
}

export interface EmptyRow {
  type: "empty";
  key: string;
  sectionId: PickerSectionId;
  label: string;
}

export type PickerRow = HeaderRow | EmojiRow | EmptyRow;

export interface PickerSection {
  id: PickerSectionId;
  key: string;
  label: string;
  emojis: Emoji[];
  emptyLabel?: string;
}

export const createSearchSections = (items: Emoji[]): PickerSection[] => [
  {
    id: "search",
    key: "search",
    label: "Search Results",
    emojis: items,
    ...(items.length === 0 ? { emptyLabel: "No results" } : {}),
  },
];

export const createCategorySections = (
  data: EmojiMartData,
  recentItems: Emoji[],
): PickerSection[] => [
  {
    id: "recent",
    key: "recent",
    label: "Recent",
    emojis: recentItems,
  },
  ...data.categories.map((category) => ({
    id: category.id,
    key: category.id,
    label: getEmojiCategoryPrettyName(category),
    emojis: getCategoryEmoji(data, category),
  })),
];

export const createPickerRows = (sections: PickerSection[], columns: number): PickerRow[] =>
  pipe(
    sections,
    Array.flatMap((section) => [
      {
        type: "header" as const,
        key: `header-${section.key}`,
        sectionId: section.id,
        label: section.label,
      },
      ...createSectionBodyRows(section, columns),
    ]),
  );

export const getHeaderRowIndexes = (rows: PickerRow[]) =>
  rows.flatMap((row, index) => (row.type === "header" ? [index] : []));

export const isEmojiCategory = (sectionId: PickerSectionId | null): sectionId is EmojiCategory =>
  sectionId !== null && sectionId !== "recent" && sectionId !== "search";

export const findCategoryRowIndex = (rows: PickerRow[], id: EmojiCategory) =>
  rows.findIndex((row) => row.type === "header" && row.sectionId === id);

const createSectionBodyRows = (section: PickerSection, columns: number): PickerRow[] => {
  if (section.emojis.length > 0) {
    return toEmojiRows(section.emojis, columns, section.id, section.key);
  }

  if (section.emptyLabel) {
    return [
      {
        type: "empty",
        key: `empty-${section.key}`,
        sectionId: section.id,
        label: section.emptyLabel,
      },
    ];
  }

  return [];
};

const getCategoryEmoji = (data: EmojiMartData, category: Category) =>
  category.emojis
    .map((emojiCode) => data.emojis[emojiCode])
    .filter((emoji): emoji is Emoji => Boolean(emoji));

const toEmojiRows = (
  items: Emoji[],
  columns: number,
  sectionId: PickerSectionId,
  keyPrefix: string,
): EmojiRow[] =>
  pipe(
    items,
    Array.chunksOf(columns),
    Array.map((emojis, index) => ({
      type: "emoji" as const,
      key: `${keyPrefix}-${index}`,
      sectionId,
      emojis,
    })),
  );
