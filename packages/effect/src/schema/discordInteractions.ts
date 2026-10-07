import { Schema } from "effect";
import { list } from "#services/discord/fields";

export const DISCORD_INTERACTION_PING = 1;

export const DISCORD_INTERACTION_COMMAND = 2;

export const DISCORD_INTERACTION_COMPONENT = 3;

const maybe = <S extends Schema.Schema.AnyNoContext>(schema: S) =>
  Schema.optionalWith(schema, { nullable: true });

export const DiscordInteractionUserSchema = Schema.Struct({
  id: Schema.String,
  username: Schema.String,
  global_name: maybe(Schema.String),
  avatar: maybe(Schema.String),
  bot: maybe(Schema.Boolean),
});

export type DiscordInteractionUser = Schema.Schema.Type<typeof DiscordInteractionUserSchema>;

export const DiscordInteractionMemberSchema = Schema.Struct({
  user: DiscordInteractionUserSchema,
  permissions: Schema.String,
  nick: maybe(Schema.String),
  roles: list(Schema.String),
});

export type DiscordInteractionMember = Schema.Schema.Type<typeof DiscordInteractionMemberSchema>;

export const DiscordInteractionChannelSchema = Schema.Struct({
  id: Schema.String,
  type: Schema.Number,
  name: maybe(Schema.String),
  parent_id: maybe(Schema.String),
  app_permissions: maybe(Schema.String),
});

export type DiscordInteractionChannel = Schema.Schema.Type<typeof DiscordInteractionChannelSchema>;

export const DiscordCommandParameterSchema = Schema.Struct({
  name: Schema.String,
  type: Schema.Number,
  value: maybe(Schema.Union(Schema.String, Schema.Number, Schema.Boolean)),
});

export type DiscordCommandParameter = Schema.Schema.Type<typeof DiscordCommandParameterSchema>;

export const DiscordCommandOptionSchema = Schema.Struct({
  ...DiscordCommandParameterSchema.fields,
  options: list(DiscordCommandParameterSchema),
});

export type DiscordCommandOption = Schema.Schema.Type<typeof DiscordCommandOptionSchema>;

const interactionFields = {
  id: Schema.String,
  application_id: Schema.String,
  token: Schema.Redacted(Schema.String),
  guild_id: maybe(Schema.String),
  channel_id: maybe(Schema.String),
  channel: maybe(DiscordInteractionChannelSchema),
  member: maybe(DiscordInteractionMemberSchema),
  user: maybe(DiscordInteractionUserSchema),
  app_permissions: maybe(Schema.String),
};

export const DiscordPingInteractionSchema = Schema.Struct({
  type: Schema.Literal(DISCORD_INTERACTION_PING),
});

export type DiscordPingInteraction = Schema.Schema.Type<typeof DiscordPingInteractionSchema>;

export const DiscordCommandInteractionSchema = Schema.Struct({
  ...interactionFields,
  type: Schema.Literal(DISCORD_INTERACTION_COMMAND),
  data: Schema.Struct({
    id: Schema.String,
    name: Schema.String,
    options: list(DiscordCommandOptionSchema),
    resolved: maybe(
      Schema.Struct({
        channels: maybe(
          Schema.Record({ key: Schema.String, value: DiscordInteractionChannelSchema }),
        ),
      }),
    ),
  }),
});

export type DiscordCommandInteraction = Schema.Schema.Type<typeof DiscordCommandInteractionSchema>;

export const DiscordComponentInteractionSchema = Schema.Struct({
  ...interactionFields,
  type: Schema.Literal(DISCORD_INTERACTION_COMPONENT),
  data: Schema.Struct({
    custom_id: Schema.String,
    component_type: Schema.Number,
    values: list(Schema.String),
  }),
  message: maybe(Schema.Struct({ id: Schema.String, channel_id: Schema.String })),
});

export type DiscordComponentInteraction = Schema.Schema.Type<
  typeof DiscordComponentInteractionSchema
>;

export const DiscordInteractionSchema = Schema.Union(
  DiscordPingInteractionSchema,
  DiscordCommandInteractionSchema,
  DiscordComponentInteractionSchema,
);

export type DiscordInteraction = Schema.Schema.Type<typeof DiscordInteractionSchema>;

const PONG = 1;

const CHANNEL_MESSAGE_WITH_SOURCE = 4;

const DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE = 5;

const DEFERRED_UPDATE_MESSAGE = 6;

const EPHEMERAL = 64;

const EphemeralFlag = Schema.Literal(EPHEMERAL);

const NoMentionsSchema = Schema.Struct({ parse: Schema.Tuple() });

export const DiscordInteractionAckSchema = Schema.Union(
  Schema.Struct({ type: Schema.Literal(PONG) }),
  Schema.Struct({
    type: Schema.Literal(CHANNEL_MESSAGE_WITH_SOURCE),
    data: Schema.Struct({
      content: Schema.String,
      flags: EphemeralFlag,
      allowed_mentions: NoMentionsSchema,
    }),
  }),
  Schema.Struct({
    type: Schema.Literal(DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE),
    data: Schema.Struct({ flags: EphemeralFlag }),
  }),
  Schema.Struct({ type: Schema.Literal(DEFERRED_UPDATE_MESSAGE) }),
);

export type DiscordInteractionAck = Schema.Schema.Type<typeof DiscordInteractionAckSchema>;

export const DISCORD_PONG = { type: PONG } satisfies DiscordInteractionAck;

export const DISCORD_DEFERRED_REPLY = {
  type: DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE,
  data: { flags: EPHEMERAL },
} satisfies DiscordInteractionAck;

export const DISCORD_DEFERRED_UPDATE = {
  type: DEFERRED_UPDATE_MESSAGE,
} satisfies DiscordInteractionAck;

export const discordEphemeralAck = (content: string) =>
  ({
    type: CHANNEL_MESSAGE_WITH_SOURCE,
    data: { content, flags: EPHEMERAL, allowed_mentions: { parse: [] } },
  }) satisfies DiscordInteractionAck;
