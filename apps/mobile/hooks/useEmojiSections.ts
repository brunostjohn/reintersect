import type { Emoji, EmojiCategory } from "@/lib/emoji/types";
import { m } from "@reintersect/copy/messages";
import { useState } from "react";
import { searchEmoji } from "@/components/emoji/emojiSearch";
import { emojiData } from "@/lib/emoji/data";
import { getRecentEmoji } from "@/lib/emoji/recents";

export interface HeaderItem {
  type: "header";
  key: string;
  title: string;
  categoryId: string;
}

export interface EmojiCellItem {
  type: "emoji";
  key: string;
  emoji: Emoji;
  categoryId: string;
}

export type PickerItem = HeaderItem | EmojiCellItem;

const RECENT_CATEGORY_ID = "recent";
const SEARCH_CATEGORY_ID = "search";
export const CATEGORY_NAMES: Record<EmojiCategory, string> = {
  people: m.ui_emoji_picker_category_people(),
  nature: m.ui_emoji_picker_category_nature(),
  foods: m.ui_emoji_picker_category_foods(),
  activity: m.ui_emoji_picker_category_activity(),
  places: m.ui_emoji_picker_category_places(),
  objects: m.ui_emoji_picker_category_objects(),
  symbols: m.ui_emoji_picker_category_symbols(),
  flags: m.ui_emoji_picker_category_flags(),
};

const nativeToEmojiMemo: { current: ReadonlyMap<string, Emoji> | null } = { current: null };

const getNativeToEmoji = () => {
  nativeToEmojiMemo.current ??= new Map(
    Object.values(emojiData.emojis).flatMap((emoji) => {
      const native = emoji.skins[0]?.native;
      return native ? [[native, emoji] as const] : [];
    }),
  );

  return nativeToEmojiMemo.current;
};

const buildBrowseItems = (recents: readonly string[]): PickerItem[] => {
  const items: PickerItem[] = [];

  const recentEmoji = recents
    .map((native) => getNativeToEmoji().get(native))
    .filter((emoji): emoji is Emoji => emoji !== undefined);

  if (recentEmoji.length > 0) {
    items.push({
      type: "header",
      key: `header-${RECENT_CATEGORY_ID}`,
      title: m.mobile_hooks_useemojisections_frequently_used(),
      categoryId: RECENT_CATEGORY_ID,
    });

    for (const emoji of recentEmoji) {
      items.push({
        type: "emoji",
        key: `${RECENT_CATEGORY_ID}-${emoji.id}`,
        emoji,
        categoryId: RECENT_CATEGORY_ID,
      });
    }
  }

  for (const category of emojiData.categories) {
    items.push({
      type: "header",
      key: `header-${category.id}`,
      title: CATEGORY_NAMES[category.id],
      categoryId: category.id,
    });

    for (const emojiId of category.emojis) {
      const emoji = emojiData.emojis[emojiId];
      if (!emoji) {
        continue;
      }

      items.push({
        type: "emoji",
        key: `${category.id}-${emoji.id}`,
        emoji,
        categoryId: category.id,
      });
    }
  }

  return items;
};

export const useEmojiSections = (search: string) => {
  const [recents] = useState(() => getRecentEmoji());

  const browseItems = buildBrowseItems(recents);

  const trimmedSearch = search.trim();
  const isSearching = trimmedSearch.length > 0;

  const searchItems: PickerItem[] = [];
  if (isSearching) {
    searchItems.push({
      type: "header",
      key: `header-${SEARCH_CATEGORY_ID}`,
      title: m.mobile_hooks_useemojisections_search_results(),
      categoryId: SEARCH_CATEGORY_ID,
    });

    for (const emoji of searchEmoji(trimmedSearch)) {
      searchItems.push({
        type: "emoji",
        key: `${SEARCH_CATEGORY_ID}-${emoji.id}`,
        emoji,
        categoryId: SEARCH_CATEGORY_ID,
      });
    }
  }

  return {
    items: isSearching ? searchItems : browseItems,
    isSearching,
  };
};
