import type { Emoji } from "#lib/components/emojiPicker/types.js";
import { BROWSER } from "esm-env";

const RECENT_EMOJI_LIMIT = 10;
const RECENT_EMOJI_STORAGE_KEY = "reintersect::recentEmoji";

export const getRecentEmoji = () => {
  if (!BROWSER) return null;

  const recentEmojiJson = localStorage.getItem(RECENT_EMOJI_STORAGE_KEY);
  if (!recentEmojiJson) return null;

  return JSON.parse(recentEmojiJson) as Emoji[];
};

export const saveRecentEmoji = (emoji: Emoji) => {
  const recentEmoji = getRecentEmoji() ?? [];
  const index = recentEmoji.findIndex((storedEmoji) => storedEmoji.id === emoji.id);

  if (index !== -1) {
    recentEmoji.splice(index, 1);
  }

  recentEmoji.unshift(emoji);

  while (recentEmoji.length > RECENT_EMOJI_LIMIT) {
    recentEmoji.pop();
  }

  localStorage.setItem(RECENT_EMOJI_STORAGE_KEY, JSON.stringify(recentEmoji));
};
