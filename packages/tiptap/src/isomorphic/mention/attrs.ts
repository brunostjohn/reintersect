import type { JSONContent } from "@tiptap/core";
import { Schema } from "effect";

export const MentionIdSchema = Schema.String.pipe(
  Schema.nonEmptyString(),
  Schema.brand("MentionId"),
);

export type MentionId = typeof MentionIdSchema.Type;
const OptionalLabelSchema = Schema.optionalWith(Schema.NullOr(Schema.String), {
  default: () => null,
});

const mentionAttrFields = {
  id: MentionIdSchema,
  text: OptionalLabelSchema,
  emoji: OptionalLabelSchema,
  contextLabel: OptionalLabelSchema,
};

export const PersonMentionAttrsSchema = Schema.Struct({
  itemType: Schema.Literal("person"),
  ...mentionAttrFields,
});

export const CircleMentionAttrsSchema = Schema.Struct({
  itemType: Schema.Literal("circle"),
  ...mentionAttrFields,
});

export const PostMentionAttrsSchema = Schema.Struct({
  itemType: Schema.Literal("post"),
  ...mentionAttrFields,
});

export const MentionAttrsSchema = Schema.Union(
  PersonMentionAttrsSchema,
  CircleMentionAttrsSchema,
  PostMentionAttrsSchema,
);

export const MentionNodeSchema = Schema.Struct({
  type: Schema.Literal("mention"),
  attrs: MentionAttrsSchema,
});

export type PersonMentionAttrs = typeof PersonMentionAttrsSchema.Type;
export type CircleMentionAttrs = typeof CircleMentionAttrsSchema.Type;
export type PostMentionAttrs = typeof PostMentionAttrsSchema.Type;
export type MentionAttrs = typeof MentionAttrsSchema.Type;
export type Mentionable = MentionAttrs["itemType"];

export const decodeMentionAttrs = Schema.decodeUnknownEither(MentionAttrsSchema);

export const mentionAttrsOption = Schema.decodeUnknownOption(MentionAttrsSchema);

const encodeMentionAttrs = Schema.encodeSync(MentionAttrsSchema);

export const makeMentionNode = (attrs: MentionAttrs): JSONContent => ({
  type: "mention",
  attrs: encodeMentionAttrs(attrs),
});
