import { Schema } from "effect";

export const EmojiColourMapSchema = Schema.Struct({
  backgroundStyle: Schema.Array(Schema.String),
  textStyle: Schema.String,
  borderStyleReacted: Schema.Array(Schema.String),
  borderStyleUnreacted: Schema.Array(Schema.String),
});

export type EmojiColourMap = typeof EmojiColourMapSchema.Type;
