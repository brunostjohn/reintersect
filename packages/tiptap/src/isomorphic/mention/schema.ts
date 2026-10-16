import { Schema } from "effect";

export const MentionIdSchema = Schema.String.pipe(
  Schema.nonEmptyString(),
  Schema.brand("MentionId"),
);

export type MentionId = typeof MentionIdSchema.Type;

export const REINTERSECT_MENTION_ID = "reintersect";

export const REINTERSECT_MENTION_TEXT = "Reintersect";

const OptionalLabelSchema = Schema.optionalWith(Schema.NullOr(Schema.String), {
  default: () => null,
});

export const mentionAttrFields = {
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

export const ReintersectMentionAttrsSchema = Schema.Struct({
  itemType: Schema.Literal("reintersect"),
  ...mentionAttrFields,
  id: MentionIdSchema.pipe(Schema.filter((id) => id === REINTERSECT_MENTION_ID)),
});

export const AppMentionAttrsSchema = Schema.Struct({
  itemType: Schema.Literal("app"),
  ...mentionAttrFields,
});

export const MentionAttrsSchema = Schema.Union(
  PersonMentionAttrsSchema,
  CircleMentionAttrsSchema,
  PostMentionAttrsSchema,
  AgentConversationMentionAttrsSchema,
  ReintersectMentionAttrsSchema,
  AppMentionAttrsSchema,
);

export const MentionNodeSchema = Schema.Struct({
  type: Schema.Literal("mention"),
  attrs: MentionAttrsSchema,
});

export type PersonMentionAttrs = typeof PersonMentionAttrsSchema.Type;
export type CircleMentionAttrs = typeof CircleMentionAttrsSchema.Type;
export type PostMentionAttrs = typeof PostMentionAttrsSchema.Type;
export type AgentConversationMentionAttrs = typeof AgentConversationMentionAttrsSchema.Type;
export type ReintersectMentionAttrs = typeof ReintersectMentionAttrsSchema.Type;
export type AppMentionAttrs = typeof AppMentionAttrsSchema.Type;
export type MentionAttrs = typeof MentionAttrsSchema.Type;
export type Mentionable = MentionAttrs["itemType"];
export type SearchableMentionable = Exclude<Mentionable, "reintersect" | "app">;

export const decodeMentionAttrs = Schema.decodeUnknownEither(MentionAttrsSchema);

export const mentionAttrsOption = Schema.decodeUnknownOption(MentionAttrsSchema);

export const mentionRawText = (attrs: { readonly text?: unknown; readonly id?: unknown }) =>
  `@${attrs.text ?? attrs.id ?? ""}`;
