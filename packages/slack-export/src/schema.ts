import { Array, Effect, Option, ParseResult, Schema } from "effect";

export const lenient = <A, I>(schema: Schema.Schema<A, I>) =>
  Schema.optional(Schema.NullOr(schema));

const unsupported = Schema.transform(
  Schema.Struct({ type: Schema.String }),
  Schema.Struct({ type: Schema.Literal("unsupported") }),
  {
    strict: true,
    decode: () => ({ type: "unsupported" as const }),
    encode: ({ type }) => ({ type }),
  },
);

const TextValueSchema = Schema.Struct({ value: lenient(Schema.String) });

export const SlackExportChannelSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  created: lenient(Schema.Number),
  creator: lenient(Schema.String),
  is_archived: lenient(Schema.Boolean),
  is_general: lenient(Schema.Boolean),
  members: lenient(Schema.Array(Schema.String)),
  topic: lenient(TextValueSchema),
  purpose: lenient(TextValueSchema),
  is_read_only: lenient(Schema.Boolean),
  properties: lenient(
    Schema.Struct({
      posting_restricted_to: lenient(
        Schema.Struct({
          type: lenient(Schema.Array(Schema.String)),
          user: lenient(Schema.Array(Schema.String)),
        }),
      ),
    }),
  ),
});

export const SlackExportUserSchema = Schema.Struct({
  id: Schema.String,
  team_id: lenient(Schema.String),
  name: lenient(Schema.String),
  real_name: lenient(Schema.String),
  deleted: lenient(Schema.Boolean),
  is_bot: lenient(Schema.Boolean),
  is_workflow_bot: lenient(Schema.Boolean),
  is_admin: lenient(Schema.Boolean),
  is_owner: lenient(Schema.Boolean),
  is_restricted: lenient(Schema.Boolean),
  is_ultra_restricted: lenient(Schema.Boolean),
  tz: lenient(Schema.String),
  profile: lenient(
    Schema.Struct({
      email: lenient(Schema.String),
      display_name: lenient(Schema.String),
      real_name: lenient(Schema.String),
      title: lenient(Schema.String),
      image_72: lenient(Schema.String),
      image_192: lenient(Schema.String),
      image_512: lenient(Schema.String),
      team: lenient(Schema.String),
      bot_id: lenient(Schema.String),
    }),
  ),
});

const RichTextStyleSchema = Schema.Struct({
  bold: lenient(Schema.Boolean),
  italic: lenient(Schema.Boolean),
  strike: lenient(Schema.Boolean),
  code: lenient(Schema.Boolean),
});

const styled = { style: lenient(RichTextStyleSchema) };

export const RichTextInlineSchema = Schema.Union(
  Schema.Struct({ type: Schema.Literal("text"), text: Schema.String, ...styled }),
  Schema.Struct({
    type: Schema.Literal("link"),
    url: Schema.String,
    text: lenient(Schema.String),
    ...styled,
  }),
  Schema.Struct({ type: Schema.Literal("user"), user_id: Schema.String, ...styled }),
  Schema.Struct({ type: Schema.Literal("channel"), channel_id: Schema.String, ...styled }),
  Schema.Struct({
    type: Schema.Literal("emoji"),
    name: Schema.String,
    unicode: lenient(Schema.String),
    skin_tone: lenient(Schema.Number),
  }),
  Schema.Struct({ type: Schema.Literal("usergroup"), usergroup_id: Schema.String, ...styled }),
  Schema.Struct({ type: Schema.Literal("broadcast"), range: Schema.String, ...styled }),
  Schema.Struct({
    type: Schema.Literal("date"),
    timestamp: Schema.Union(Schema.Number, Schema.NumberFromString),
    fallback: lenient(Schema.String),
  }),
  unsupported,
);

export type RichTextInline = typeof RichTextInlineSchema.Type;

const RichTextSectionSchema = Schema.Struct({
  type: Schema.Literal("rich_text_section"),
  elements: Schema.Array(RichTextInlineSchema),
});

export const RichTextElementSchema = Schema.Union(
  RichTextSectionSchema,
  Schema.Struct({
    type: Schema.Literal("rich_text_list"),
    style: lenient(Schema.String),
    indent: lenient(Schema.Number),
    elements: Schema.Array(RichTextSectionSchema),
  }),
  Schema.Struct({
    type: Schema.Literal("rich_text_preformatted"),
    elements: Schema.Array(RichTextInlineSchema),
  }),
  Schema.Struct({
    type: Schema.Literal("rich_text_quote"),
    elements: Schema.Array(RichTextInlineSchema),
  }),
  unsupported,
);

export type RichTextElement = typeof RichTextElementSchema.Type;

export const SlackMessageBlockSchema = Schema.Union(
  Schema.Struct({
    type: Schema.Literal("rich_text"),
    elements: Schema.Array(RichTextElementSchema),
  }),
  unsupported,
);

export type SlackMessageBlock = typeof SlackMessageBlockSchema.Type;

export const SlackExportFileSchema = Schema.Struct({
  id: Schema.String,
  name: lenient(Schema.String),
  title: lenient(Schema.String),
  mimetype: lenient(Schema.String),
  filetype: lenient(Schema.String),
  size: lenient(Schema.Number),
  url_private: lenient(Schema.String),
  url_private_download: lenient(Schema.String),
  permalink: lenient(Schema.String),
  mode: lenient(Schema.String),
  is_external: lenient(Schema.Boolean),
});

export type SlackExportFile = typeof SlackExportFileSchema.Type;

export const SlackExportReactionSchema = Schema.Struct({
  name: Schema.String,
  users: lenient(Schema.Array(Schema.String)),
  count: lenient(Schema.Number),
});

export type SlackExportReaction = typeof SlackExportReactionSchema.Type;

export const SlackExportMessageSchema = Schema.Struct({
  type: lenient(Schema.String),
  subtype: lenient(Schema.String),
  ts: Schema.String,
  user: lenient(Schema.String),
  bot_id: lenient(Schema.String),
  app_id: lenient(Schema.String),
  text: lenient(Schema.String),
  thread_ts: lenient(Schema.String),
  parent_user_id: lenient(Schema.String),
  reply_count: lenient(Schema.Number),
  reply_users: lenient(Schema.Array(Schema.String)),
  latest_reply: lenient(Schema.String),
  hidden: lenient(Schema.Boolean),
  edited: lenient(Schema.Struct({ ts: lenient(Schema.String), user: lenient(Schema.String) })),
  user_profile: lenient(
    Schema.Struct({
      display_name: lenient(Schema.String),
      real_name: lenient(Schema.String),
      name: lenient(Schema.String),
      image_72: lenient(Schema.String),
      team: lenient(Schema.String),
    }),
  ),
  username: lenient(Schema.String),
  bot_profile: lenient(
    Schema.Struct({
      name: lenient(Schema.String),
      icons: lenient(Schema.Struct({ image_72: lenient(Schema.String) })),
    }),
  ),
  files: lenient(Schema.Array(SlackExportFileSchema)),
  reactions: lenient(Schema.Array(SlackExportReactionSchema)),
  blocks: lenient(Schema.Array(SlackMessageBlockSchema)),
  pinned_to: lenient(Schema.Array(Schema.String)),
  user_team: lenient(Schema.String),
  source_team: lenient(Schema.String),
});

export const SlackMessageTeamsSchema = Schema.Struct({
  user_team: lenient(Schema.String),
  source_team: lenient(Schema.String),
  user_profile: lenient(Schema.Struct({ team: lenient(Schema.String) })),
});

export type SlackExportChannel = typeof SlackExportChannelSchema.Type;

export type SlackExportUser = typeof SlackExportUserSchema.Type;

export type SlackExportMessage = typeof SlackExportMessageSchema.Type;

const JsonArraySchema = Schema.parseJson(Schema.Array(Schema.Unknown));

export const issuePaths = (error: ParseResult.ParseError) =>
  Array.dedupe(
    Array.map(ParseResult.ArrayFormatter.formatErrorSync(error), (issue) =>
      issue.path.map(String).join("."),
    ),
  ).join(", ");

export const decodeJsonArray = <A, I>(item: Schema.Schema<A, I>, json: string) =>
  Schema.decodeUnknown(JsonArraySchema)(json).pipe(
    Effect.map((values) => {
      const decoded = Array.map(values, (value) =>
        Schema.decodeUnknownOption(item, { onExcessProperty: "ignore" })(value),
      );

      return {
        values: Array.getSomes(decoded),
        invalidCount: Array.filter(decoded, Option.isNone).length,
      };
    }),
  );
