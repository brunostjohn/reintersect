import type {
  Category,
  CustomEmojiPickerItem,
  CustomEmojiPickerSection,
  CustomEmojiPickerSectionIcon,
  CustomEmojiPickerSectionSource,
  Emoji,
  EmojiCategory,
  EmojiMartData,
  PickerCategoryId,
  PickerCell,
} from "#lib/components/emojiPicker/types.js";
import { m } from "@reintersect/copy/messages";
import { Array, Option, pipe } from "effect";
import { getEmojiCategoryPrettyName } from "#lib/components/emojiPicker/utils.js";

export const SECTION_HEADER_HEIGHT = 32;
export const DEFAULT_COLUMN_COUNT = 9;
export const COMPACT_COLUMN_COUNT = 8;
export const COMPACT_PICKER_WIDTH = 396;

export type CustomSectionId = `custom:${string}`;

export type PickerSectionId = EmojiCategory | "recent" | "search" | CustomSectionId;

export interface HeaderRow {
  type: "header";
  key: string;
  sectionId: PickerSectionId;
  label: string;
  icon?: CustomEmojiPickerSectionIcon;
}

export interface EmojiRow {
  type: "emoji";
  key: string;
  sectionId: PickerSectionId;
  cells: PickerCell[];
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
  icon?: CustomEmojiPickerSectionIcon;
  cells: PickerCell[];
  emptyLabel?: string;
}

export const addPickerCell = (source: CustomEmojiPickerSectionSource): PickerCell => ({
  kind: "add",
  source,
});

export const standardPickerCell = (emoji: Emoji): PickerCell => ({ kind: "standard", emoji });

export const customPickerCell = (item: CustomEmojiPickerItem): PickerCell => ({
  kind: "custom",
  item,
});

export const cellKey = (cell: PickerCell) => {
  switch (cell.kind) {
    case "standard":
      return `standard:${cell.emoji.id}`;
    case "custom":
      return `custom:${cell.item.id}`;
    case "add":
      return "add";
  }
};

export const createSearchSections = (cells: PickerCell[]): PickerSection[] => [
  {
    id: "search",
    key: "search",
    label: m.ui_emoji_picker_search_results(),
    cells,
    ...(cells.length === 0 ? { emptyLabel: m.common_feedback_no_results_plain() } : {}),
  },
];

export const createCategorySections = (
  data: EmojiMartData,
  recentCells: PickerCell[],
  customSections: ReadonlyArray<CustomEmojiPickerSection>,
): PickerSection[] => [
  {
    id: "recent",
    key: "recent",
    label: m.ui_emoji_picker_recent(),
    cells: recentCells,
  },
  ...createCustomSections(customSections),
  ...data.categories.map((category) => ({
    id: category.id,
    key: category.id,
    label: getEmojiCategoryPrettyName(category.id),
    cells: getCategoryEmoji(data, category).map(standardPickerCell),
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
        ...(section.icon ? { icon: section.icon } : {}),
      },
      ...createSectionBodyRows(section, columns),
    ]),
  );

export const getHeaderRowIndexes = (rows: PickerRow[]) =>
  rows.flatMap((row, index) => (row.type === "header" ? [index] : []));

export const isCustomSectionId = (
  sectionId: PickerSectionId | null,
): sectionId is CustomSectionId => sectionId?.startsWith("custom:") ?? false;

export const isEmojiCategory = (sectionId: PickerSectionId | null): sectionId is EmojiCategory =>
  sectionId !== null &&
  sectionId !== "recent" &&
  sectionId !== "search" &&
  !isCustomSectionId(sectionId);

export const toPickerCategoryId = (sectionId: PickerSectionId | null): PickerCategoryId | null => {
  if (isCustomSectionId(sectionId)) return "custom";
  if (isEmojiCategory(sectionId)) return sectionId;
  return null;
};

export const firstCustomSectionId = (rows: PickerRow[]) =>
  pipe(
    rows,
    Array.findFirst((row) => row.type === "header" && isCustomSectionId(row.sectionId)),
    Option.map((row) => row.sectionId),
    Option.getOrNull,
  );

export const findCategoryRowIndex = (rows: PickerRow[], id: PickerSectionId) =>
  rows.findIndex((row) => row.type === "header" && row.sectionId === id);

const createCustomSections = (sections: ReadonlyArray<CustomEmojiPickerSection>) =>
  pipe(
    sections,
    Array.filter((section) => section.addable || section.items.length > 0),
    Array.map(
      (section): PickerSection => ({
        id: `custom:${section.id}`,
        key: `custom:${section.id}`,
        label: section.label,
        icon: section.icon,
        cells: [
          ...section.items.map(customPickerCell),
          ...(section.addable ? [addPickerCell(section.source)] : []),
        ],
      }),
    ),
  );

const createSectionBodyRows = (section: PickerSection, columns: number): PickerRow[] => {
  if (section.cells.length > 0) return toCellRows(section, columns);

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

const toCellRows = (section: PickerSection, columns: number): EmojiRow[] =>
  pipe(
    section.cells,
    Array.chunksOf(columns),
    Array.map((cells, index) => ({
      type: "emoji" as const,
      key: `${section.key}-${index}`,
      sectionId: section.id,
      cells,
    })),
  );
