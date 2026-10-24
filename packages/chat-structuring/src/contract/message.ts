import { Schema } from "effect";
import { IdSchema, IsoTimestampSchema, ReferenceKeySchema, TextSchema } from "./primitives.ts";

export const DESCRIPTION_MAX = 300;

const DescriptionSchema = Schema.String.pipe(
  Schema.nonEmptyString(),
  Schema.maxLength(2 * (DESCRIPTION_MAX + 1)),
);

export const AuthorKindSchema = Schema.Literal("member", "agent", "app", "external");

export const AttachmentKindSchema = Schema.Literal("image", "video", "file", "doc", "gif");

export const MessageSourceSchema = Schema.Literal("native", "slack", "discord");

export const BlockKindSchema = Schema.Literal(
  "app",
  "reference",
  "run",
  "decision",
  "chat",
  "poll",
);

export const ChatAttachmentSchema = Schema.Struct({
  kind: AttachmentKindSchema,
  name: Schema.optionalWith(Schema.String, { exact: true }),
  caption: Schema.optionalWith(Schema.String, { exact: true }),
  text: Schema.optionalWith(DescriptionSchema, { exact: true }),
});

export const ChatBlockSchema = Schema.Struct({
  kind: BlockKindSchema,
  title: Schema.optionalWith(DescriptionSchema, { exact: true }),
  summary: Schema.optionalWith(DescriptionSchema, { exact: true }),
});

export const ChatReactionSchema = Schema.Struct({
  emoji: Schema.String.pipe(Schema.nonEmptyString()),
  actorIds: Schema.Array(IdSchema),
});

export const ChatMessageSchema = Schema.Struct({
  id: IdSchema,
  authorId: IdSchema,
  authorKind: AuthorKindSchema,
  createdAt: IsoTimestampSchema,
  editedAt: Schema.optionalWith(IsoTimestampSchema, { exact: true }),
  text: TextSchema,
  replyToId: Schema.optionalWith(IdSchema, { exact: true }),
  threadRootId: Schema.optionalWith(IdSchema, { exact: true }),
  mentions: Schema.Array(IdSchema),
  references: Schema.Array(ReferenceKeySchema),
  attachments: Schema.Array(ChatAttachmentSchema),
  blocks: Schema.optionalWith(Schema.Array(ChatBlockSchema), { exact: true }),
  reactions: Schema.Array(ChatReactionSchema),
  source: MessageSourceSchema,
});

export type AuthorKind = typeof AuthorKindSchema.Type;
export type AttachmentKind = typeof AttachmentKindSchema.Type;
export type MessageSource = typeof MessageSourceSchema.Type;
export type BlockKind = typeof BlockKindSchema.Type;
export type ChatAttachment = typeof ChatAttachmentSchema.Type;
export type ChatBlock = typeof ChatBlockSchema.Type;
export type ChatReaction = typeof ChatReactionSchema.Type;
export type ChatMessage = typeof ChatMessageSchema.Type;
