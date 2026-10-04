import { Schema } from "effect";

const SlackRichTextBlocksSchema = Schema.Array(
  Schema.Record({ key: Schema.String, value: Schema.Unknown }),
);

const SlackEditedSchema = Schema.Struct({
  user: Schema.optional(Schema.String),
  ts: Schema.String,
});

export const SlackFileSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.optional(Schema.String),
  mimetype: Schema.optional(Schema.String),
  size: Schema.optional(Schema.Number),
  url_private_download: Schema.optional(Schema.String),
  mode: Schema.optional(Schema.String),
  is_external: Schema.optional(Schema.Boolean),
});

export type SlackFile = Schema.Schema.Type<typeof SlackFileSchema>;

export const SlackInnerMessageSchema = Schema.Struct({
  ts: Schema.String,
  text: Schema.optional(Schema.String),
  blocks: Schema.optional(SlackRichTextBlocksSchema),
  user: Schema.optional(Schema.String),
  bot_id: Schema.optional(Schema.String),
  thread_ts: Schema.optional(Schema.String),
  subtype: Schema.optional(Schema.String),
  edited: Schema.optional(SlackEditedSchema),
  files: Schema.optional(Schema.Array(SlackFileSchema)),
});

export type SlackInnerMessage = Schema.Schema.Type<typeof SlackInnerMessageSchema>;

export const SlackMessageEventSchema = Schema.Struct({
  type: Schema.Literal("message"),
  channel: Schema.String,
  ts: Schema.String,
  user: Schema.optional(Schema.String),
  text: Schema.optional(Schema.String),
  blocks: Schema.optional(SlackRichTextBlocksSchema),
  thread_ts: Schema.optional(Schema.String),
  subtype: Schema.optional(Schema.String),
  bot_id: Schema.optional(Schema.String),
  app_id: Schema.optional(Schema.String),
  files: Schema.optional(Schema.Array(SlackFileSchema)),
  edited: Schema.optional(SlackEditedSchema),
  hidden: Schema.optional(Schema.Boolean),
  message: Schema.optional(SlackInnerMessageSchema),
  previous_message: Schema.optional(SlackInnerMessageSchema),
  deleted_ts: Schema.optional(Schema.String),
  user_team: Schema.optional(Schema.String),
  source_team: Schema.optional(Schema.String),
  channel_type: Schema.optional(Schema.String),
});

export type SlackMessageEvent = Schema.Schema.Type<typeof SlackMessageEventSchema>;

const SlackReactionItemSchema = Schema.Union(
  Schema.Struct({
    type: Schema.Literal("message"),
    channel: Schema.String,
    ts: Schema.String,
  }),
  Schema.Struct({
    type: Schema.Literal("file", "file_comment"),
    file: Schema.optional(Schema.String),
    file_comment: Schema.optional(Schema.String),
  }),
);

export const SlackReactionEventSchema = Schema.Struct({
  type: Schema.Literal("reaction_added", "reaction_removed"),
  user: Schema.String,
  reaction: Schema.String,
  item: SlackReactionItemSchema,
  item_user: Schema.optional(Schema.String),
  event_ts: Schema.optional(Schema.String),
});

export type SlackReactionEvent = Schema.Schema.Type<typeof SlackReactionEventSchema>;

export const SlackMembershipEventSchema = Schema.Struct({
  type: Schema.Literal("member_joined_channel", "member_left_channel"),
  user: Schema.String,
  channel: Schema.String,
  channel_type: Schema.optional(Schema.String),
  team: Schema.optional(Schema.String),
  inviter: Schema.optional(Schema.String),
});

export type SlackMembershipEvent = Schema.Schema.Type<typeof SlackMembershipEventSchema>;

export const SlackUserChangeEventSchema = Schema.Struct({
  type: Schema.Literal("user_change"),
  user: Schema.Struct({
    id: Schema.String,
    team_id: Schema.optional(Schema.String),
    deleted: Schema.optional(Schema.Boolean),
    profile: Schema.Struct({
      real_name: Schema.optional(Schema.String),
      display_name: Schema.optional(Schema.String),
      image_192: Schema.optional(Schema.String),
      image_72: Schema.optional(Schema.String),
    }),
  }),
});

export type SlackUserChangeEvent = Schema.Schema.Type<typeof SlackUserChangeEventSchema>;

export const SlackAppUninstalledEventSchema = Schema.Struct({
  type: Schema.Literal("app_uninstalled"),
});

export const SlackTokensRevokedEventSchema = Schema.Struct({
  type: Schema.Literal("tokens_revoked"),
  tokens: Schema.Struct({
    bot: Schema.optional(Schema.Array(Schema.String)),
    oauth: Schema.optional(Schema.Array(Schema.String)),
  }),
});

export type SlackTokensRevokedEvent = Schema.Schema.Type<typeof SlackTokensRevokedEventSchema>;

export const SlackModeledEventTypeSchema = Schema.Literal(
  "message",
  "reaction_added",
  "reaction_removed",
  "member_joined_channel",
  "member_left_channel",
  "user_change",
  "app_uninstalled",
  "tokens_revoked",
);

const isModeledEventType = Schema.is(SlackModeledEventTypeSchema);

export const SlackUnmodeledEventSchema = Schema.Struct({
  type: Schema.String.pipe(
    Schema.filter((type) => !isModeledEventType(type), {
      message: () => "Slack event type is modeled by a dedicated schema",
    }),
  ),
});

export type SlackUnmodeledEvent = Schema.Schema.Type<typeof SlackUnmodeledEventSchema>;

export const SlackEventSchema = Schema.Union(
  SlackMessageEventSchema,
  SlackReactionEventSchema,
  SlackMembershipEventSchema,
  SlackUserChangeEventSchema,
  SlackAppUninstalledEventSchema,
  SlackTokensRevokedEventSchema,
  SlackUnmodeledEventSchema,
);

export type SlackEvent = Schema.Schema.Type<typeof SlackEventSchema>;

export const SlackUrlVerificationSchema = Schema.Struct({
  type: Schema.Literal("url_verification"),
  challenge: Schema.String,
  token: Schema.optional(Schema.String),
});

export type SlackUrlVerification = Schema.Schema.Type<typeof SlackUrlVerificationSchema>;

export const SlackAuthorizationSchema = Schema.Struct({
  team_id: Schema.NullOr(Schema.String),
  user_id: Schema.String,
  is_bot: Schema.Boolean,
  is_enterprise_install: Schema.optional(Schema.Boolean),
});

export const SlackEventCallbackSchema = Schema.Struct({
  type: Schema.Literal("event_callback"),
  team_id: Schema.String,
  api_app_id: Schema.String,
  event_id: Schema.String,
  event_time: Schema.Number,
  is_ext_shared_channel: Schema.optional(Schema.Boolean),
  authorizations: Schema.optional(Schema.Array(SlackAuthorizationSchema)),
  event: SlackEventSchema,
});

export type SlackEventCallback = Schema.Schema.Type<typeof SlackEventCallbackSchema>;

export const SlackEnvelopeSchema = Schema.Union(
  SlackUrlVerificationSchema,
  SlackEventCallbackSchema,
);

export type SlackEnvelope = Schema.Schema.Type<typeof SlackEnvelopeSchema>;

export const decodeSlackEnvelope = Schema.decodeUnknown(SlackEnvelopeSchema, {
  onExcessProperty: "ignore",
});
