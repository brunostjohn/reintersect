import { Schema } from "effect";
import { count, flag, list, nullable, text } from "./fields";

const PermissionBits = Schema.optionalWith(Schema.String, { nullable: true, default: () => "0" });

export const DiscordUserSchema = Schema.Struct({
  id: Schema.String,
  username: text,
  globalName: nullable(Schema.String).pipe(Schema.fromKey("global_name")),
  avatar: nullable(Schema.String),
  bot: flag,
  system: flag,
});

export const DiscordRoleSchema = Schema.Struct({
  id: Schema.String,
  name: text,
  permissions: PermissionBits,
  position: count,
  managed: flag,
});

export const DiscordGuildEmojiSchema = Schema.Struct({
  id: Schema.String,
  name: nullable(Schema.String),
  animated: flag,
  available: Schema.optionalWith(Schema.Boolean, { nullable: true, default: () => true }),
});

export const DiscordGuildSummarySchema = Schema.Struct({
  id: Schema.String,
  name: text,
  icon: nullable(Schema.String),
  ownerId: nullable(Schema.String).pipe(Schema.fromKey("owner_id")),
});

export const DiscordGuildSchema = Schema.Struct({
  ...DiscordGuildSummarySchema.fields,
  systemChannelId: nullable(Schema.String).pipe(Schema.fromKey("system_channel_id")),
  rulesChannelId: nullable(Schema.String).pipe(Schema.fromKey("rules_channel_id")),
  description: nullable(Schema.String),
  vanityUrlCode: nullable(Schema.String).pipe(Schema.fromKey("vanity_url_code")),
  approximateMemberCount: nullable(Schema.Number).pipe(Schema.fromKey("approximate_member_count")),
  roles: list(DiscordRoleSchema),
  emojis: list(DiscordGuildEmojiSchema),
});

export const DiscordPermissionOverwriteSchema = Schema.Struct({
  id: Schema.String,
  type: count,
  allow: PermissionBits,
  deny: PermissionBits,
});

export const DiscordForumTagSchema = Schema.Struct({
  id: Schema.String,
  name: text,
  moderated: flag,
  emojiId: nullable(Schema.String).pipe(Schema.fromKey("emoji_id")),
  emojiName: nullable(Schema.String).pipe(Schema.fromKey("emoji_name")),
});

export const DiscordChannelSchema = Schema.Struct({
  id: Schema.String,
  type: Schema.Number,
  name: nullable(Schema.String),
  topic: nullable(Schema.String),
  parentId: nullable(Schema.String).pipe(Schema.fromKey("parent_id")),
  position: count,
  nsfw: flag,
  permissionOverwrites: list(DiscordPermissionOverwriteSchema).pipe(
    Schema.fromKey("permission_overwrites"),
  ),
  lastMessageId: nullable(Schema.String).pipe(Schema.fromKey("last_message_id")),
  availableTags: list(DiscordForumTagSchema).pipe(Schema.fromKey("available_tags")),
  flags: count,
});

export const DiscordThreadMetadataSchema = Schema.Struct({
  archived: flag,
  archiveTimestamp: nullable(Schema.String).pipe(Schema.fromKey("archive_timestamp")),
  locked: flag,
  createTimestamp: nullable(Schema.String).pipe(Schema.fromKey("create_timestamp")),
});

export const DiscordThreadSchema = Schema.Struct({
  id: Schema.String,
  type: Schema.Number,
  parentId: nullable(Schema.String).pipe(Schema.fromKey("parent_id")),
  name: nullable(Schema.String),
  ownerId: nullable(Schema.String).pipe(Schema.fromKey("owner_id")),
  lastMessageId: nullable(Schema.String).pipe(Schema.fromKey("last_message_id")),
  messageCount: nullable(Schema.Number).pipe(Schema.fromKey("message_count")),
  totalMessageSent: nullable(Schema.Number).pipe(Schema.fromKey("total_message_sent")),
  memberCount: nullable(Schema.Number).pipe(Schema.fromKey("member_count")),
  appliedTags: list(Schema.String).pipe(Schema.fromKey("applied_tags")),
  flags: count,
  threadMetadata: nullable(DiscordThreadMetadataSchema).pipe(Schema.fromKey("thread_metadata")),
});

export const DiscordThreadPageSchema = Schema.Struct({
  threads: list(DiscordThreadSchema),
  hasMore: flag.pipe(Schema.fromKey("has_more")),
});

export const DiscordMemberSchema = Schema.Struct({
  user: DiscordUserSchema,
  nick: nullable(Schema.String),
  avatar: nullable(Schema.String),
  roles: list(Schema.String),
  joinedAt: nullable(Schema.String).pipe(Schema.fromKey("joined_at")),
});

export const DiscordOAuthTokenSchema = Schema.Struct({
  accessToken: Schema.propertySignature(Schema.Redacted(Schema.String)).pipe(
    Schema.fromKey("access_token"),
  ),
  guild: nullable(DiscordGuildSummarySchema),
});

export const DiscordCurrentUserSchema = Schema.Struct({ id: Schema.String });

export const DiscordCreatedMessageSchema = Schema.Struct({
  id: Schema.String,
  channelId: Schema.propertySignature(Schema.String).pipe(Schema.fromKey("channel_id")),
});
