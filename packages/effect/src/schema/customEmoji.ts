import { Schema } from "effect";

export const CUSTOM_EMOJI_NAME_MIN_LENGTH = 2;
export const CUSTOM_EMOJI_NAME_MAX_LENGTH = 32;
export const CUSTOM_EMOJI_NAME_CHARSET = "a-z0-9_+.-";
export const CUSTOM_EMOJI_ALIAS_LIMIT = 20;
export const CUSTOM_EMOJI_NAME_PATTERN = new RegExp(
  `^[${CUSTOM_EMOJI_NAME_CHARSET}]{${CUSTOM_EMOJI_NAME_MIN_LENGTH},${CUSTOM_EMOJI_NAME_MAX_LENGTH}}$`,
);

export const CustomEmojiNameSchema = Schema.compose(Schema.Trim, Schema.Lowercase).pipe(
  Schema.pattern(CUSTOM_EMOJI_NAME_PATTERN),
  Schema.brand("CustomEmojiName"),
  Schema.annotations({
    identifier: "CustomEmojiName",
    description:
      "Workspace custom emoji name, written as :name: in text. Trimmed and lowercased, then 2 to 32 characters of a-z, 0-9, underscore, hyphen, plus or dot.",
  }),
);

export type CustomEmojiName = typeof CustomEmojiNameSchema.Type;

export const CUSTOM_EMOJI_SHORTCODE_PATTERN = new RegExp(
  `:([${CUSTOM_EMOJI_NAME_CHARSET}]{${CUSTOM_EMOJI_NAME_MIN_LENGTH},${CUSTOM_EMOJI_NAME_MAX_LENGTH}}):`,
);

export const CUSTOM_EMOJI_MEANING_MAX_LENGTH = 120;

export const CustomEmojiMeaningSchema = Schema.Trim.pipe(
  Schema.minLength(1),
  Schema.maxLength(CUSTOM_EMOJI_MEANING_MAX_LENGTH),
  Schema.pattern(/^[^\r\n]+$/),
  Schema.annotations({
    identifier: "CustomEmojiMeaning",
    description:
      "One line a team writes to say what a custom emoji means to them, at most 120 characters.",
  }),
);

export type CustomEmojiMeaning = typeof CustomEmojiMeaningSchema.Type;

export const CUSTOM_EMOJI_CAPTION_MAX_LENGTH = 240;
