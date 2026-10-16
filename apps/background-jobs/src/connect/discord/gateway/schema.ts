import { DiscordFields } from "@reintersect/effect/services";
import { Schema } from "effect";

const { count, flag, list, nullable, text } = DiscordFields;

const bits = Schema.optionalWith(Schema.String, { nullable: true, default: () => "0" });

const guildId = nullable(Schema.String).pipe(Schema.fromKey("guild_id"));

const channelId = Schema.propertySignature(Schema.String).pipe(Schema.fromKey("channel_id"));

export const GatewayRecordSchema = Schema.Record({ key: Schema.String, value: Schema.Unknown });

export const GatewayMessageSchema = Schema.Struct({
  id: Schema.String,
  channelId,
  type: count,
  author: nullable(Schema.Struct({ id: Schema.String, bot: flag })),
  webhookId: nullable(Schema.String).pipe(Schema.fromKey("webhook_id")),
  applicationId: nullable(Schema.String).pipe(Schema.fromKey("application_id")),
  editedTimestamp: nullable(Schema.String).pipe(Schema.fromKey("edited_timestamp")),
  embeds: nullable(Schema.Array(Schema.Struct({ type: nullable(Schema.String) }))),
});

export const GatewayMessageDeleteSchema = Schema.Struct({ id: Schema.String, channelId });

export const GatewayMessageDeleteBulkSchema = Schema.Struct({
  ids: Schema.Array(Schema.String),
  channelId,
});

export const GatewayReactionSchema = Schema.Struct({
  messageId: Schema.propertySignature(Schema.String).pipe(Schema.fromKey("message_id")),
  channelId,
  userId: nullable(Schema.String).pipe(Schema.fromKey("user_id")),
  emoji: nullable(Schema.Struct({ id: nullable(Schema.String), name: nullable(Schema.String) })),
});

export const GatewayOverwriteSchema = Schema.Struct({
  id: Schema.String,
  type: count,
  allow: bits,
  deny: bits,
});

export const GatewayChannelSchema = Schema.Struct({
  id: Schema.String,
  guildId,
  type: Schema.Number,
  name: nullable(Schema.String),
  parentId: nullable(Schema.String).pipe(Schema.fromKey("parent_id")),
  ownerId: nullable(Schema.String).pipe(Schema.fromKey("owner_id")),
  flags: count,
  overwrites: list(GatewayOverwriteSchema).pipe(Schema.fromKey("permission_overwrites")),
});

export const GatewayChannelPointerSchema = Schema.Struct({ channelId });

export const GatewayRoleSchema = Schema.Struct({ id: Schema.String, permissions: bits });

export const GatewayGuildSchema = Schema.Struct({
  id: Schema.String,
  unavailable: flag,
  ownerId: nullable(Schema.String).pipe(Schema.fromKey("owner_id")),
  roles: list(GatewayRoleSchema),
  channels: list(GatewayChannelSchema),
  threads: list(GatewayChannelSchema),
});

export const GatewayRoleChangeSchema = Schema.Struct({
  guildId: Schema.propertySignature(Schema.String).pipe(Schema.fromKey("guild_id")),
  role: nullable(GatewayRoleSchema),
  roleId: nullable(Schema.String).pipe(Schema.fromKey("role_id")),
});

export const GatewayThreadListSyncSchema = Schema.Struct({
  guildId: Schema.propertySignature(Schema.String).pipe(Schema.fromKey("guild_id")),
  threads: list(GatewayChannelSchema),
});

const GatewayUserSchema = Schema.Struct({
  id: Schema.String,
  username: text,
  globalName: nullable(Schema.String).pipe(Schema.fromKey("global_name")),
  avatar: nullable(Schema.String),
  bot: flag,
});

export const GatewayMemberSchema = Schema.Struct({
  user: GatewayUserSchema,
  nick: nullable(Schema.String),
  avatar: nullable(Schema.String),
  roles: list(Schema.String),
});

export const GatewayMemberChangeSchema = Schema.Struct({
  ...GatewayMemberSchema.fields,
  guildId: Schema.propertySignature(Schema.String).pipe(Schema.fromKey("guild_id")),
});

export const GatewayMemberRemoveSchema = Schema.Struct({
  guildId: Schema.propertySignature(Schema.String).pipe(Schema.fromKey("guild_id")),
  user: Schema.Struct({ id: Schema.String }),
});

export const GatewayMembersChunkSchema = Schema.Struct({
  guildId: Schema.propertySignature(Schema.String).pipe(Schema.fromKey("guild_id")),
  members: list(GatewayMemberSchema),
  chunkIndex: count.pipe(Schema.fromKey("chunk_index")),
  chunkCount: count.pipe(Schema.fromKey("chunk_count")),
  nonce: nullable(Schema.String),
});
