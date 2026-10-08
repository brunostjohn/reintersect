import { Schema } from "effect";
import { EmojiColourMapSchema } from "./schema";

const decodeEmojiColourMaps = Schema.decodeUnknownSync(
  Schema.Record({ key: Schema.String, value: EmojiColourMapSchema }),
);

export const loadEmojiColourMaps = () =>
  import("./emojiMaps.json").then(({ default: maps }) => decodeEmojiColourMaps(maps));
