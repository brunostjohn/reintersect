import { Schema } from "effect";

const DiscordSnowflakeSchema = Schema.String.pipe(Schema.pattern(/^\d{1,22}$/));

const DiscordChannelKindSchema = Schema.Literal("text", "announcement", "forum", "media");

export const DiscordChannelPermissionSchema = Schema.Literal(
  "SendMessages",
  "SendMessagesInThreads",
  "CreatePublicThreads",
  "ReadMessageHistory",
  "AddReactions",
  "ManageWebhooks",
  "EmbedLinks",
  "PinMessages",
);

export type DiscordChannelPermission = typeof DiscordChannelPermissionSchema.Type;

const DiscordForumTagOptionSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  moderated: Schema.Boolean,
});

export type DiscordForumTagOption = typeof DiscordForumTagOptionSchema.Type;

const DiscordInstallChannelSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  kind: DiscordChannelKindSchema,
  private: Schema.Boolean,
  missing: Schema.Array(DiscordChannelPermissionSchema),
  requireTag: Schema.Boolean,
  tags: Schema.Array(DiscordForumTagOptionSchema),
  connectedElsewhere: Schema.Boolean,
});

export const DiscordInstallChannelsSchema = Schema.Struct({
  installation: Schema.Struct({
    guildName: Schema.String,
    guildIconUrl: Schema.NullOr(Schema.String),
  }),
  categories: Schema.Array(
    Schema.Struct({
      id: Schema.NullOr(Schema.String),
      name: Schema.NullOr(Schema.String),
      channels: Schema.Array(DiscordInstallChannelSchema),
    }),
  ),
});

export const DiscordChooseChannelPayloadSchema = Schema.Struct({
  channelId: DiscordSnowflakeSchema,
  defaultTagId: Schema.optionalWith(DiscordSnowflakeSchema, { as: "Option" }),
});
