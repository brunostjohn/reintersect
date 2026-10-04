import { Schema } from "effect";

const lenient = <A, I>(schema: Schema.Schema<A, I>) => Schema.optional(Schema.NullOr(schema));

export const SnowflakeSchema = Schema.String.pipe(Schema.pattern(/^\d{1,20}$/));

const DceRoleSchema = Schema.Struct({
  id: SnowflakeSchema,
  name: lenient(Schema.String),
});

export const DceUserSchema = Schema.Struct({
  id: SnowflakeSchema,
  name: lenient(Schema.String),
  discriminator: lenient(Schema.String),
  nickname: lenient(Schema.String),
  isBot: lenient(Schema.Boolean),
  roles: lenient(Schema.Array(DceRoleSchema)),
  avatarUrl: lenient(Schema.String),
});

export const DceEmojiSchema = Schema.Struct({
  id: lenient(Schema.String),
  name: lenient(Schema.String),
  code: lenient(Schema.String),
  isAnimated: lenient(Schema.Boolean),
  imageUrl: lenient(Schema.String),
});

export const DceAttachmentSchema = Schema.Struct({
  id: SnowflakeSchema,
  url: lenient(Schema.String),
  fileName: lenient(Schema.String),
  fileSizeBytes: lenient(Schema.Number),
});

const DceEmbedSchema = Schema.Struct({
  title: lenient(Schema.String),
  description: lenient(Schema.String),
  inlineEmojis: lenient(Schema.Array(DceEmojiSchema)),
});

const DceStickerSchema = Schema.Struct({
  id: Schema.String,
  name: lenient(Schema.String),
});

const DceReactionSchema = Schema.Struct({
  emoji: DceEmojiSchema,
  count: lenient(Schema.Number),
});

const DceReferenceSchema = Schema.Struct({
  type: lenient(Schema.String),
  messageId: lenient(Schema.String),
  channelId: lenient(Schema.String),
});

const DceForwardedMessageSchema = Schema.Struct({
  content: lenient(Schema.String),
  attachments: lenient(Schema.Array(DceAttachmentSchema)),
});

const DceInteractionSchema = Schema.Struct({
  name: lenient(Schema.String),
});

export const DceMessageSchema = Schema.Struct({
  id: SnowflakeSchema,
  type: lenient(Schema.String),
  timestamp: lenient(Schema.String),
  timestampEdited: lenient(Schema.String),
  isPinned: lenient(Schema.Boolean),
  content: lenient(Schema.String),
  author: DceUserSchema,
  attachments: lenient(Schema.Array(DceAttachmentSchema)),
  embeds: lenient(Schema.Array(DceEmbedSchema)),
  stickers: lenient(Schema.Array(DceStickerSchema)),
  reactions: lenient(Schema.Array(DceReactionSchema)),
  mentions: lenient(Schema.Array(DceUserSchema)),
  reference: lenient(DceReferenceSchema),
  forwardedMessage: lenient(DceForwardedMessageSchema),
  interaction: lenient(DceInteractionSchema),
  inlineEmojis: lenient(Schema.Array(DceEmojiSchema)),
});

export const DceExportSchema = Schema.Struct({
  guild: Schema.Struct({
    id: SnowflakeSchema,
    name: lenient(Schema.String),
    iconUrl: lenient(Schema.String),
  }),
  channel: Schema.Struct({
    id: SnowflakeSchema,
    type: Schema.String,
    categoryId: lenient(SnowflakeSchema),
    category: lenient(Schema.String),
    name: lenient(Schema.String),
    topic: lenient(Schema.String),
  }),
  dateRange: lenient(
    Schema.Struct({
      after: lenient(Schema.String),
      before: lenient(Schema.String),
    }),
  ),
  exportedAt: lenient(Schema.String),
  messages: Schema.Array(Schema.Unknown),
  messageCount: lenient(Schema.Number),
});

export type DceUser = typeof DceUserSchema.Type;

export type DceEmoji = typeof DceEmojiSchema.Type;

export type DceAttachment = typeof DceAttachmentSchema.Type;

export type DceMessage = typeof DceMessageSchema.Type;

export type DceExport = typeof DceExportSchema.Type;
