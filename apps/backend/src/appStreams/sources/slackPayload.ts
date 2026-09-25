import { Schema } from "effect";

const unknownVariant = Schema.transform(
  Schema.Unknown,
  Schema.Struct({ type: Schema.Literal("unknown") }),
  { strict: true, decode: () => ({ type: "unknown" as const }), encode: (value) => value },
);

const SlackTextSchema = Schema.Struct({
  type: Schema.optional(Schema.String),
  text: Schema.String,
});

const SlackButtonSchema = Schema.Struct({
  type: Schema.Literal("button"),
  text: Schema.optional(SlackTextSchema),
  url: Schema.optional(Schema.String),
});

const SlackContextImageSchema = Schema.Struct({
  type: Schema.Literal("image"),
  alt_text: Schema.optional(Schema.String),
});

const SlackContextTextSchema = Schema.Struct({
  type: Schema.Literal("mrkdwn", "plain_text"),
  text: Schema.String,
});

export const SlackBlockSchema = Schema.Union(
  Schema.Struct({
    type: Schema.Literal("section"),
    text: Schema.optional(SlackTextSchema),
    fields: Schema.optional(Schema.Array(SlackTextSchema)),
  }),
  Schema.Struct({ type: Schema.Literal("header"), text: SlackTextSchema }),
  Schema.Struct({
    type: Schema.Literal("context"),
    elements: Schema.Array(
      Schema.Union(SlackContextTextSchema, SlackContextImageSchema, unknownVariant),
    ),
  }),
  Schema.Struct({ type: Schema.Literal("divider") }),
  Schema.Struct({
    type: Schema.Literal("image"),
    image_url: Schema.String,
    alt_text: Schema.optional(Schema.String),
  }),
  Schema.Struct({
    type: Schema.Literal("actions"),
    elements: Schema.Array(Schema.Union(SlackButtonSchema, unknownVariant)),
  }),
  unknownVariant,
);

export const SlackAttachmentSchema = Schema.Struct({
  fallback: Schema.optional(Schema.String),
  color: Schema.optional(Schema.String),
  pretext: Schema.optional(Schema.String),
  author_name: Schema.optional(Schema.String),
  author_link: Schema.optional(Schema.String),
  title: Schema.optional(Schema.String),
  title_link: Schema.optional(Schema.String),
  text: Schema.optional(Schema.String),
  fields: Schema.optional(
    Schema.Array(
      Schema.Struct({
        title: Schema.optional(Schema.String),
        value: Schema.optional(Schema.String),
        short: Schema.optional(Schema.Unknown),
      }),
    ),
  ),
  footer: Schema.optional(Schema.String),
  ts: Schema.optional(Schema.Union(Schema.Number, Schema.String)),
  image_url: Schema.optional(Schema.String),
});

export const SlackPayloadSchema = Schema.Struct({
  text: Schema.optional(Schema.String),
  blocks: Schema.optional(Schema.Array(SlackBlockSchema)),
  attachments: Schema.optional(Schema.Array(SlackAttachmentSchema)),
  username: Schema.optional(Schema.String),
  icon_url: Schema.optional(Schema.String),
  icon_emoji: Schema.optional(Schema.String),
  mrkdwn: Schema.optional(Schema.Boolean),
});
