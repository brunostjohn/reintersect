import { Schema } from "effect";
import { list, nullable, text } from "#services/discord/fields";
import { DiscordChannelSchema, DiscordThreadMetadataSchema } from "#services/discord/schema";

export const DiscordIdentitySchema = Schema.Struct({
  id: Schema.String,
  username: text,
  globalName: nullable(Schema.String).pipe(Schema.fromKey("global_name")),
  avatar: nullable(Schema.String),
});

export const DiscordConnectChannelSchema = Schema.Struct({
  ...DiscordChannelSchema.fields,
  guildId: nullable(Schema.String).pipe(Schema.fromKey("guild_id")),
  ownerId: nullable(Schema.String).pipe(Schema.fromKey("owner_id")),
  appliedTags: list(Schema.String).pipe(Schema.fromKey("applied_tags")),
  threadMetadata: nullable(DiscordThreadMetadataSchema).pipe(Schema.fromKey("thread_metadata")),
});

export const DiscordGatewayBotSchema = Schema.Struct({
  url: Schema.String,
  shards: Schema.Number,
  sessionStartLimit: Schema.propertySignature(
    Schema.Struct({
      total: Schema.Number,
      remaining: Schema.Number,
      resetAfter: Schema.propertySignature(Schema.Number).pipe(Schema.fromKey("reset_after")),
      maxConcurrency: Schema.propertySignature(Schema.Number).pipe(
        Schema.fromKey("max_concurrency"),
      ),
    }),
  ).pipe(Schema.fromKey("session_start_limit")),
});

export const DiscordWebhookSchema = Schema.Struct({
  id: Schema.String,
  token: Schema.Redacted(Schema.String),
});

export const DiscordCreatedThreadSchema = Schema.Struct({ id: Schema.String });

export const DiscordCreatedForumPostSchema = Schema.Struct({
  id: Schema.String,
  message: nullable(Schema.Struct({ id: Schema.String })),
});

export const DiscordRegisteredCommandSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
});
