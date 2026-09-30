import type { FuseIndex, FuseIndexRecords, IFuseOptions } from "fuse.js";
import type {
  CustomEmojiPickerItem,
  Emoji,
  EmojiMartData,
} from "#lib/components/emojiPicker/types.js";
import Fuse from "fuse.js";
import emojisJson from "#lib/components/emojiPicker/emojiData.json" with { type: "json" };
import emojiIndexJson from "#lib/emojiPickerIndex.json" with { type: "json" };

interface SerializedFuseIndex {
  readonly keys: readonly string[];
  readonly records: FuseIndexRecords;
}

interface CreateEmojiFuseOptions {
  readonly emojis: EmojiMartData;
  readonly emojiIndex?: FuseIndex<Emoji>;
}

const EMOJI_FUSE_OPTIONS: IFuseOptions<Emoji> = {
  keys: [
    { name: "name", weight: 1 },
    { name: "keywords", weight: 0.5 },
    { name: "emoticons", weight: 0.2 },
  ],
  shouldSort: true,
  threshold: 0.3,
  isCaseSensitive: false,
  includeScore: true,
  minMatchCharLength: 1,
};

const CUSTOM_EMOJI_FUSE_OPTIONS: IFuseOptions<CustomEmojiPickerItem> = {
  keys: [
    { name: "name", weight: 1 },
    { name: "aliases", weight: 0.8 },
  ],
  shouldSort: true,
  threshold: 0.3,
  isCaseSensitive: false,
  minMatchCharLength: 1,
};

const emojiIndexMemo: { current: FuseIndex<Emoji> | null } = { current: null };
const emojiListMemo: { current: Emoji[] | null } = { current: null };
const emojiShortcodeByCharacterMemo: { current: ReadonlyMap<string, string> | null } = {
  current: null,
};
const emojiFuseMemo: { current: Fuse<Emoji> | null } = { current: null };

const parseEmojiIndex = (index: unknown) => Fuse.parseIndex<Emoji>(index as SerializedFuseIndex);

const getEmojiIndex = () => {
  emojiIndexMemo.current ??= parseEmojiIndex(emojiIndexJson);
  return emojiIndexMemo.current;
};

const getEmojiList = () => {
  emojiListMemo.current ??= Object.values(getEmojis().emojis);
  return emojiListMemo.current;
};

export const getEmojis = () => emojisJson as EmojiMartData;

export const getStandardEmojiShortcode = (character: string) => {
  emojiShortcodeByCharacterMemo.current ??= new Map(
    getEmojiList().flatMap(({ id, skins }) => skins.map(({ native }) => [native, id] as const)),
  );

  return emojiShortcodeByCharacterMemo.current.get(character);
};

export const getEmojiFuse = () => {
  emojiFuseMemo.current ??= new Fuse(getEmojiList(), EMOJI_FUSE_OPTIONS, getEmojiIndex());
  return emojiFuseMemo.current;
};

export const createEmojiFuse = ({ emojis, emojiIndex }: CreateEmojiFuseOptions) =>
  new Fuse(
    Object.values(emojis.emojis),
    EMOJI_FUSE_OPTIONS,
    emojiIndex ? parseEmojiIndex(emojiIndex) : getEmojiIndex(),
  );

export const createCustomEmojiFuse = (items: ReadonlyArray<CustomEmojiPickerItem>) =>
  new Fuse(items, CUSTOM_EMOJI_FUSE_OPTIONS);

export const searchCustomEmoji = (fuse: Fuse<CustomEmojiPickerItem>, query: string) =>
  fuse.search(query).map((result) => result.item);
