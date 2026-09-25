import type { CustomEmojiPickerItem, EmojiMartData } from "#lib/components/emojiPicker/types.js";
import { Array, Option, pipe, Record, Schema } from "effect";
import { BROWSER } from "esm-env";
import {
  customPickerCell,
  standardPickerCell,
} from "#lib/components/emojiPicker/emojiPickerRows.js";

const RECENT_EMOJI_LIMIT = 10;
const RECENT_EMOJI_STORAGE_KEY = "reintersect::recentEmoji:v2";
const LEGACY_RECENT_EMOJI_STORAGE_KEY = "reintersect::recentEmoji";

const RecentEmojiEntrySchema = Schema.Union(
  Schema.Struct({ kind: Schema.Literal("standard"), id: Schema.String }),
  Schema.Struct({ kind: Schema.Literal("custom"), id: Schema.String }),
);

const RecentEmojiFromJson = Schema.parseJson(Schema.Array(RecentEmojiEntrySchema));

export type RecentEmojiEntry = typeof RecentEmojiEntrySchema.Type;

interface RecentEmojiSources {
  readonly standard: EmojiMartData;
  readonly custom: ReadonlyMap<string, CustomEmojiPickerItem>;
}

export const getRecentEmoji = () => {
  if (!BROWSER) return null;

  return pipe(
    Option.fromNullable(localStorage.getItem(RECENT_EMOJI_STORAGE_KEY)),
    Option.flatMap(Schema.decodeUnknownOption(RecentEmojiFromJson)),
    Option.getOrNull,
  );
};

export const saveRecentEmoji = (entry: RecentEmojiEntry) => {
  const recentEmoji = pipe(
    getRecentEmoji() ?? [],
    Array.filter((stored) => stored.kind !== entry.kind || stored.id !== entry.id),
    Array.prepend(entry),
    Array.take(RECENT_EMOJI_LIMIT),
  );

  localStorage.removeItem(LEGACY_RECENT_EMOJI_STORAGE_KEY);
  localStorage.setItem(RECENT_EMOJI_STORAGE_KEY, JSON.stringify(recentEmoji));
};

export const resolveRecentEmoji = (
  entries: ReadonlyArray<RecentEmojiEntry>,
  sources: RecentEmojiSources,
) =>
  Array.filterMap(entries, (entry) => {
    switch (entry.kind) {
      case "standard":
        return Option.map(Record.get(sources.standard.emojis, entry.id), standardPickerCell);
      case "custom":
        return Option.map(Option.fromNullable(sources.custom.get(entry.id)), customPickerCell);
    }
  });
