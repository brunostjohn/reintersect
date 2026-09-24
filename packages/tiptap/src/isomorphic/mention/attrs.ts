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

export const AgentConversationMentionAttrsSchema = Schema.Struct({
  itemType: Schema.Literal("agentConversation"),
  ...mentionAttrFields,
});

export const MentionAttrsSchema = Schema.Union(
  PersonMentionAttrsSchema,
  CircleMentionAttrsSchema,
  PostMentionAttrsSchema,
  AgentConversationMentionAttrsSchema,
);

export const MentionNodeSchema = Schema.Struct({
  type: Schema.Literal("mention"),
  attrs: MentionAttrsSchema,
});

export type PersonMentionAttrs = typeof PersonMentionAttrsSchema.Type;
export type CircleMentionAttrs = typeof CircleMentionAttrsSchema.Type;
export type PostMentionAttrs = typeof PostMentionAttrsSchema.Type;
export type AgentConversationMentionAttrs = typeof AgentConversationMentionAttrsSchema.Type;
export type MentionAttrs = typeof MentionAttrsSchema.Type;
export type Mentionable = MentionAttrs["itemType"];

export const decodeMentionAttrs = Schema.decodeUnknownEither(MentionAttrsSchema);

export const mentionAttrsOption = Schema.decodeUnknownOption(MentionAttrsSchema);

interface PersonMentionNodeOptions {
  itemType: "person";
  id: MentionId;
  text: string;
}

interface CircleMentionNodeOptions {
  itemType: "circle";
  id: MentionId;
  text: string;
  emoji: string | null;
}

interface PostMentionNodeOptions {
  itemType: "post";
  id: MentionId;
  text: string;
  emoji: string | null;
  contextLabel: string | null;
}

interface AgentConversationMentionNodeOptions {
  itemType: "agentConversation";
  id: MentionId;
  text: string;
  contextLabel: string | null;
}

type MentionNodeOptions =
  | PersonMentionNodeOptions
  | CircleMentionNodeOptions
  | PostMentionNodeOptions
  | AgentConversationMentionNodeOptions;

const MentionNodeAttrsSchema = Schema.Struct({
  itemType: Schema.Literal("person", "circle", "post", "agentConversation"),
  ...mentionAttrFields,
});

const encodeMentionAttrs = Schema.encodeSync(MentionNodeAttrsSchema);

export const makeMentionNode = (options: MentionNodeOptions): JSONContent => ({
  type: "mention",
  attrs: encodeMentionAttrs({
    itemType: options.itemType,
    id: options.id,
    text: options.text,
    emoji: options.itemType === "circle" || options.itemType === "post" ? options.emoji : null,
    contextLabel:
      options.itemType === "post" || options.itemType === "agentConversation"
        ? options.contextLabel
        : null,
  }),
});

export const personMentionNode = (id: string, text: string): JSONContent =>
  makeMentionNode({ itemType: "person", id: MentionIdSchema.make(id), text });
