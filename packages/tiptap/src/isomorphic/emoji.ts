import type { EmojiItem, EmojiStorage } from "@tiptap/extension-emoji";
import { Emoji as BaseEmoji, emojis } from "@tiptap/extension-emoji";
import { Array, HashMap, HashSet, Option, pipe } from "effect";

const storageByEmojiSet = new WeakMap<readonly EmojiItem[], EmojiStorage>();
const shortcodesByEmojiSet = new WeakMap<readonly EmojiItem[], HashSet.HashSet<string>>();
const charactersByEmojiSet = new WeakMap<readonly EmojiItem[], HashMap.HashMap<string, string>>();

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

const standardEmojiShortcodes = () => {
  const cached = shortcodesByEmojiSet.get(emojis);
  if (cached) return cached;

  const built = HashSet.fromIterable(
    Array.flatMap(emojis, ({ name, shortcodes }) =>
      Array.map([name, ...shortcodes], (shortcode) => shortcode.toLowerCase()),
    ),
  );
  shortcodesByEmojiSet.set(emojis, built);
  return built;
};

const standardEmojiCharacters = () => {
  const cached = charactersByEmojiSet.get(emojis);
  if (cached) return cached;

  const withCharacter = Array.filterMap(emojis, ({ emoji, name, shortcodes }) =>
    Option.map(Option.fromNullable(emoji), (character) => ({ character, name, shortcodes })),
  );
  const shortcodeEntries = Array.flatMap(withCharacter, ({ character, shortcodes }) =>
    Array.map(shortcodes, (shortcode) => [shortcode.toLowerCase(), character] as const),
  );
  const nameEntries = Array.map(
    withCharacter,
    ({ character, name }) => [name.toLowerCase(), character] as const,
  );
  const built = HashMap.fromIterable([...shortcodeEntries, ...nameEntries]);
  charactersByEmojiSet.set(emojis, built);
  return built;
};

const shortcodeCandidates = (name: string) => {
  const lowered = name.toLowerCase();

  return [lowered, lowered.replaceAll("-", "_"), lowered.replaceAll("_", "-")];
};

export const isStandardEmojiShortcode = (name: string) => {
  const shortcodes = standardEmojiShortcodes();

  return Array.some(shortcodeCandidates(name), (candidate) => HashSet.has(shortcodes, candidate));
};

export const standardEmojiCharacter = (name: string) => {
  const characters = standardEmojiCharacters();

  return pipe(
    shortcodeCandidates(name),
    Array.findFirst((candidate) => HashMap.get(characters, candidate)),
  );
};
