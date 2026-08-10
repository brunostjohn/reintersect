import type { EmojiItem, EmojiStorage } from "@tiptap/extension-emoji";
import { Emoji as BaseEmoji } from "@tiptap/extension-emoji";

const storageByEmojiSet = new WeakMap<readonly EmojiItem[], EmojiStorage>();

export const Emoji = BaseEmoji.extend({
  addStorage() {
    const emojiSet = this.options.emojis as readonly EmojiItem[];
    const cached = storageByEmojiSet.get(emojiSet);
    if (cached) return cached;

    const storage = this.parent?.() as EmojiStorage;
    storageByEmojiSet.set(emojiSet, storage);
    return storage;
  },
});
