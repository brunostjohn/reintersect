import type { Emoji, EmojiCategory } from "@/lib/emoji/types";
import type { CustomEmojiItem } from "./types";
import Fuse from "fuse.js";
import { emojiData } from "@/lib/emoji/data";

const FUSE_KEYWORDS_WEIGHT = 0.5;
const FUSE_THRESHOLD = 0.3;
const NO_MATCH = Number.POSITIVE_INFINITY;
const NAME_MATCH_LIMIT = 1;
const CATEGORY_EVIDENCE = 2;
const WORD_SEPARATOR = /[\s_-]+/;

const CUSTOM_ALIASES_WEIGHT = 0.8;

const memo: {
  fuse: Fuse<Emoji> | null;
  categoryById: ReadonlyMap<string, EmojiCategory> | null;
  custom: { items: ReadonlyArray<CustomEmojiItem>; fuse: Fuse<CustomEmojiItem> } | null;
} = { fuse: null, categoryById: null, custom: null };

const getFuse = () => {
  memo.fuse ??= new Fuse(Object.values(emojiData.emojis), {
    keys: [
      { name: "name", weight: 1 },
      { name: "keywords", weight: FUSE_KEYWORDS_WEIGHT },
    ],
    shouldSort: true,
    threshold: FUSE_THRESHOLD,
    isCaseSensitive: false,
    minMatchCharLength: 1,
  });

  return memo.fuse;
};

const getCategoryById = () => {
  memo.categoryById ??= new Map(
    emojiData.categories.flatMap((category) =>
      category.emojis.map((emojiId) => [emojiId, category.id] as const),
    ),
  );

  return memo.categoryById;
};

const termRank = (emoji: Emoji, term: string) => {
  const name = emoji.name.toLowerCase();
  const nameWords = [...name.split(WORD_SEPARATOR), ...emoji.id.split(WORD_SEPARATOR)];
  const keywords = emoji.keywords.map((keyword) => keyword.toLowerCase());
  if (name === term || emoji.id === term) return 0;
  if (nameWords.some((word) => word.startsWith(term))) return 1;
  if (keywords.includes(term)) return 2;
  if (keywords.some((keyword) => keyword.startsWith(term))) return 3;
  if (name.includes(term)) return 4;
  if (keywords.some((keyword) => keyword.includes(term))) return 5;
  return NO_MATCH;
};

interface RankedEmoji {
  emoji: Emoji;
  ranks: number[];
}

const isNameMatch = ({ ranks }: RankedEmoji) => ranks.every((rank) => rank <= NAME_MATCH_LIMIT);

const total = ({ ranks }: RankedEmoji) => ranks.reduce((sum, rank) => sum + rank, 0);

export const searchEmoji = (query: string): Emoji[] => {
  const terms = query.toLowerCase().split(WORD_SEPARATOR).filter(Boolean);
  const categoryById = getCategoryById();
  const matches = Object.values(emojiData.emojis)
    .map((emoji) => ({ emoji, ranks: terms.map((term) => termRank(emoji, term)) }))
    .filter((match) => total(match) !== NO_MATCH);
  const nameMatches = matches.filter(isNameMatch);
  const nameCategories = new Set(nameMatches.map(({ emoji }) => categoryById.get(emoji.id)));
  const relevant = matches.filter(
    (match) =>
      nameMatches.length < CATEGORY_EVIDENCE ||
      isNameMatch(match) ||
      nameCategories.has(categoryById.get(match.emoji.id)),
  );

  if (relevant.length === 0) {
    return getFuse()
      .search(query)
      .map((result) => result.item);
  }

  return relevant
    .sort(
      (left, right) =>
        total(left) - total(right) || left.emoji.name.length - right.emoji.name.length,
    )
    .map(({ emoji }) => emoji);
};

const getCustomFuse = (items: ReadonlyArray<CustomEmojiItem>) => {
  const cached = memo.custom;
  if (cached !== null && cached.items === items) return cached.fuse;

  const fuse = new Fuse(items, {
    keys: [
      { name: "name", weight: 1 },
      { name: "aliases", weight: CUSTOM_ALIASES_WEIGHT },
    ],
    shouldSort: true,
    threshold: FUSE_THRESHOLD,
    isCaseSensitive: false,
    minMatchCharLength: 1,
  });
  memo.custom = { items, fuse };

  return fuse;
};

export const searchCustomEmoji = (items: ReadonlyArray<CustomEmojiItem>, query: string) =>
  getCustomFuse(items)
    .search(query)
    .map((result) => result.item);
