import { Schema } from "effect";
import { count, flag, list, nullable, text } from "./fields";
import { DiscordUserSchema } from "./schema";

export const DiscordAttachmentSchema = Schema.Struct({
  id: Schema.String,
  filename: text,
  title: nullable(Schema.String),
  description: nullable(Schema.String),
  contentType: nullable(Schema.String).pipe(Schema.fromKey("content_type")),
  size: count,
  url: Schema.String,
  proxyUrl: nullable(Schema.String).pipe(Schema.fromKey("proxy_url")),
  width: nullable(Schema.Number),
  height: nullable(Schema.Number),
  flags: count,
});

export const DiscordEmbedSchema = Schema.Struct({
  image: nullable(Schema.Struct({ url: Schema.String })),
  thumbnail: nullable(Schema.Struct({ url: Schema.String })),
  title: nullable(Schema.String),
  description: nullable(Schema.String),
  url: nullable(Schema.String),
  type: nullable(Schema.String),
  author: nullable(Schema.Struct({ name: text })),
  fields: list(Schema.Struct({ name: text, value: text })),
  footer: nullable(Schema.Struct({ text })),
});

export const DiscordReactionSchema = Schema.Struct({
  emoji: Schema.Struct({
    id: nullable(Schema.String),
    name: nullable(Schema.String),
    animated: flag,
  }),
  count,
  me: flag,
  countDetails: nullable(Schema.Struct({ burst: count, normal: count })).pipe(
    Schema.fromKey("count_details"),
  ),
});

export const DiscordMessageReferenceSchema = Schema.Struct({
  type: count,
  messageId: nullable(Schema.String).pipe(Schema.fromKey("message_id")),
  channelId: nullable(Schema.String).pipe(Schema.fromKey("channel_id")),
  guildId: nullable(Schema.String).pipe(Schema.fromKey("guild_id")),
});

export const DiscordMessageSnapshotSchema = Schema.Struct({
  message: Schema.Struct({
    content: text,
    attachments: list(DiscordAttachmentSchema),
    embeds: list(DiscordEmbedSchema),
    timestamp: nullable(Schema.String),
  }),
});

const PollMedia = Schema.Struct({ text: nullable(Schema.String) });

export const DiscordPollSchema = Schema.Struct({
  question: PollMedia,
  answers: list(
    Schema.Struct({
      answerId: nullable(Schema.Number).pipe(Schema.fromKey("answer_id")),
      pollMedia: Schema.propertySignature(PollMedia).pipe(Schema.fromKey("poll_media")),
    }),
  ),
});

export const DiscordMessageSchema = Schema.Struct({
  id: Schema.String,
  channelId: Schema.propertySignature(Schema.String).pipe(Schema.fromKey("channel_id")),
  type: Schema.Number,
  content: text,
  author: DiscordUserSchema,
  webhookId: nullable(Schema.String).pipe(Schema.fromKey("webhook_id")),
  applicationId: nullable(Schema.String).pipe(Schema.fromKey("application_id")),
  timestamp: Schema.String,
  editedTimestamp: nullable(Schema.String).pipe(Schema.fromKey("edited_timestamp")),
  pinned: flag,
  mentions: list(DiscordUserSchema),
  mentionRoles: list(Schema.String).pipe(Schema.fromKey("mention_roles")),
  mentionEveryone: flag.pipe(Schema.fromKey("mention_everyone")),
  attachments: list(DiscordAttachmentSchema),
  embeds: list(DiscordEmbedSchema),
  reactions: list(DiscordReactionSchema),
  messageReference: nullable(DiscordMessageReferenceSchema).pipe(
    Schema.fromKey("message_reference"),
  ),
  referencedMessage: nullable(Schema.Struct({ id: Schema.String })).pipe(
    Schema.fromKey("referenced_message"),
  ),
  messageSnapshots: list(DiscordMessageSnapshotSchema).pipe(Schema.fromKey("message_snapshots")),
  thread: nullable(Schema.Struct({ id: Schema.String, name: nullable(Schema.String) })),
  stickerItems: list(Schema.Struct({ id: Schema.String, name: text })).pipe(
    Schema.fromKey("sticker_items"),
  ),
  poll: nullable(DiscordPollSchema),
  flags: count,
  interactionMetadata: nullable(Schema.Struct({})).pipe(Schema.fromKey("interaction_metadata")),
});
