import type { EmojiItem, EmojiOptions, EmojiStorage } from "@tiptap/extension-emoji";
import { Emoji as BaseEmoji, emojis } from "@tiptap/extension-emoji";
import { Array } from "effect";
import { StandardEmojiCatalog } from "#isomorphic/standardEmojis.generated.ts";

const storageByEmojiSet = new WeakMap<readonly EmojiItem[], EmojiStorage>();

const standardEmojiItems = Array.zipWith(
  emojis,
  StandardEmojiCatalog,
  (item, [, emoji]): EmojiItem => ({ ...item, emoji }),
);

export const Emoji = BaseEmoji.extend({
  addOptions() {
    return { ...(this.parent?.() as EmojiOptions), emojis: standardEmojiItems };
  },

  addStorage() {
    const emojiSet = this.options.emojis as readonly EmojiItem[];
    const cached = storageByEmojiSet.get(emojiSet);
    if (cached) return cached;

    const storage = this.parent?.() as EmojiStorage;
    storageByEmojiSet.set(emojiSet, storage);
    return storage;
  },
});
