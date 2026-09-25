import type { JSONContent } from "@tiptap/core";
import { CustomEmojiNameSchema } from "@reintersect/effect/schema/customEmoji";
import { Schema } from "effect";

export const CustomEmojiAttrsSchema = Schema.Struct({
  id: Schema.NonEmptyString,
  name: CustomEmojiNameSchema,
});

export type CustomEmojiAttrs = typeof CustomEmojiAttrsSchema.Type;

export const decodeCustomEmojiAttrs = Schema.decodeUnknownEither(CustomEmojiAttrsSchema);

export const customEmojiAttrsOption = Schema.decodeUnknownOption(CustomEmojiAttrsSchema);

export const customEmojiShortcode = (name: string) => `:${name}:`;

export const makeCustomEmojiNode = ({ id, name }: { id: string; name: string }): JSONContent => ({
  type: "customEmoji",
  attrs: { id, name },
});
