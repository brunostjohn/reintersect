import type { Emoji, EmojiCategory, EmojiMartData } from "@/lib/emoji/types";
import type {
  CategoryEntry,
  CustomEmojiItem,
  CustomEmojiSection,
  PickerCell,
  PickerSection,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { ReactionKeyFromString } from "@reintersect/effect/schema/reactionKey";
import { Array, Option, pipe, Schema } from "effect";
import { EMOJI_COLUMNS } from "./emojiRows";

const decodeReactionKey = Schema.decodeUnknownOption(ReactionKeyFromString);

export const CATEGORY_LABELS: Record<EmojiCategory, string> = {
  people: m.ui_emoji_picker_category_people(),
  nature: m.ui_emoji_picker_category_nature(),
  foods: m.ui_emoji_picker_category_foods(),
  activity: m.ui_emoji_picker_category_activity(),
  places: m.ui_emoji_picker_category_places(),
  objects: m.ui_emoji_picker_category_objects(),
  symbols: m.ui_emoji_picker_category_symbols(),
  flags: m.ui_emoji_picker_category_flags(),
};

const standardCell = (emoji: Emoji): PickerCell => ({ kind: "standard", emoji });

const customCell = (item: CustomEmojiItem): PickerCell => ({ kind: "custom", item });

const nativeIndex = new WeakMap<EmojiMartData, ReadonlyMap<string, Emoji>>();

const emojiByNative = (data: EmojiMartData) => {
  const cached = nativeIndex.get(data);
  if (cached) return cached;

  const index = new Map(
    Object.values(data.emojis).flatMap((emoji) =>
      Array.map(emoji.skins, ({ native }) => [native, emoji] as const),
    ),
  );
  nativeIndex.set(data, index);

  return index;
};

interface RecentCellsOptions {
  readonly recents: ReadonlyArray<string>;
  readonly data: EmojiMartData;
  readonly custom: ReadonlyArray<CustomEmojiItem>;
}

export const recentCells = ({ recents, data, custom }: RecentCellsOptions) => {
  const customById = new Map(Array.map(custom, (item) => [item.id, item] as const));
  const resolved = Array.filterMap(recents, (key) =>
    pipe(
      decodeReactionKey(key),
      Option.flatMap((decoded) =>
        decoded._tag === "custom"
          ? Option.map(Option.fromNullable(customById.get(decoded.customEmojiId)), customCell)
          : Option.map(Option.fromNullable(emojiByNative(data).get(decoded.emoji)), standardCell),
      ),
    ),
  );

  return resolved.length > 0
    ? resolved
    : Array.map(Object.values(data.emojis).slice(0, EMOJI_COLUMNS), standardCell);
};

interface BrowseSectionsOptions {
  readonly data: EmojiMartData;
  readonly recents: ReadonlyArray<string>;
  readonly custom: ReadonlyArray<CustomEmojiSection>;
  readonly addable: boolean;
}

export const browseSections = ({ data, recents, custom, addable }: BrowseSectionsOptions) => {
  const customItems = Array.flatMap(custom, (section) => section.items);
  const recent: PickerSection = {
    key: "recent",
    categoryId: "recent",
    title: m.ui_emoji_picker_recent(),
    cells: recentCells({ recents, data, custom: customItems }),
  };
  const customSections = Array.map(
    custom,
    (section): PickerSection => ({
      key: `custom:${section.id}`,
      categoryId: "custom",
      title: section.label,
      icon: section.icon,
      cells: [
        ...Array.map(section.items, customCell),
        ...(addable ? [{ kind: "add", source: section.source } satisfies PickerCell] : []),
      ],
    }),
  );
  const standardSections = Array.map(
    data.categories,
    (category): PickerSection => ({
      key: category.id,
      categoryId: category.id,
      title: CATEGORY_LABELS[category.id],
      cells: Array.filterMap(category.emojis, (id) =>
        Option.map(Option.fromNullable(data.emojis[id]), standardCell),
      ),
    }),
  );

  return [
    recent,
    ...Array.filter(customSections, (section) => section.cells.length > 0),
    ...standardSections,
  ];
};

interface SearchSectionsOptions {
  readonly custom: ReadonlyArray<CustomEmojiItem>;
  readonly standard: ReadonlyArray<Emoji>;
}

export const searchSections = ({ custom, standard }: SearchSectionsOptions): PickerSection[] => {
  const cells = [...Array.map(custom, customCell), ...Array.map(standard, standardCell)];

  return [
    {
      key: "search",
      categoryId: "search",
      title: m.ui_emoji_picker_search_results(),
      cells,
      ...(cells.length === 0 ? { emptyLabel: m.common_feedback_no_results_plain() } : {}),
    },
  ];
};

export const categoryEntries = (sections: ReadonlyArray<PickerSection>) =>
  Array.dedupeWith(
    Array.map(
      sections,
      (section): CategoryEntry => ({
        categoryId: section.categoryId,
        label:
          section.categoryId === "custom" ? m.ui_emoji_picker_category_custom() : section.title,
      }),
    ),
    (left: CategoryEntry, right: CategoryEntry) => left.categoryId === right.categoryId,
  );
