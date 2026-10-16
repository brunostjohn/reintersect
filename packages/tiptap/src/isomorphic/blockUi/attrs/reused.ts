import { Option, Schema } from "effect";
import { standardEmojiCharacter } from "#isomorphic/emoji.ts";
import { MentionAttrsSchema } from "#isomorphic/mention/schema.ts";
import { LinkHrefSchema, ShortLabelSchema } from "./vocabulary.ts";

const EmptyAttrsSchema = Schema.Struct({});

export const HeadingAttrsSchema = Schema.Struct({ level: Schema.Literal(1, 2, 3) });

export const OrderedListAttrsSchema = Schema.Struct({
  start: Schema.optional(Schema.Int.pipe(Schema.between(1, 9999))),
  type: Schema.optional(Schema.NullOr(Schema.Literal("1", "a", "A", "i", "I"))),
});

export const CodeBlockAttrsSchema = Schema.Struct({
  language: Schema.optional(
    Schema.NullOr(Schema.String.pipe(Schema.pattern(/^[A-Za-z0-9+#._-]{1,32}$/u))),
  ),
});

export const EmojiAttrsSchema = Schema.Struct({
  name: Schema.String.pipe(
    Schema.filter(
      (name) => Option.isSome(standardEmojiCharacter(name)) || "Emoji must be a standard emoji",
    ),
  ),
});

export const LinkMarkAttrsSchema = Schema.Struct({
  href: LinkHrefSchema,
  title: Schema.optional(Schema.NullOr(ShortLabelSchema)),
  target: Schema.optional(Schema.NullOr(Schema.Literal("_blank"))),
  rel: Schema.optional(Schema.NullOr(Schema.Literal("noopener noreferrer nofollow"))),
  class: Schema.optional(Schema.Null),
});

export const BLOCK_UI_REUSED_ATTRS_SCHEMAS = {
  hardBreak: EmptyAttrsSchema,
  mention: MentionAttrsSchema,
  emoji: EmojiAttrsSchema,
  bulletList: EmptyAttrsSchema,
  orderedList: OrderedListAttrsSchema,
  listItem: EmptyAttrsSchema,
  blockquote: EmptyAttrsSchema,
  paragraph: EmptyAttrsSchema,
  heading: HeadingAttrsSchema,
  codeBlock: CodeBlockAttrsSchema,
};

export const BLOCK_UI_MARK_ATTRS_SCHEMAS = {
  bold: EmptyAttrsSchema,
  italic: EmptyAttrsSchema,
  strike: EmptyAttrsSchema,
  code: EmptyAttrsSchema,
  link: LinkMarkAttrsSchema,
};

export type HeadingAttrs = typeof HeadingAttrsSchema.Type;
export type OrderedListAttrs = typeof OrderedListAttrsSchema.Type;
export type CodeBlockAttrs = typeof CodeBlockAttrsSchema.Type;
export type EmojiAttrs = typeof EmojiAttrsSchema.Type;
export type LinkMarkAttrs = typeof LinkMarkAttrsSchema.Type;
