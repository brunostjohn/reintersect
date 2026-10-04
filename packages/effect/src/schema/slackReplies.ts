import { Schema } from "effect";

const SlackMrkdwnTextSchema = Schema.Struct({
  type: Schema.Literal("mrkdwn"),
  text: Schema.String,
});

const SlackButtonSchema = Schema.Struct({
  type: Schema.Literal("button"),
  action_id: Schema.String,
  text: Schema.Struct({ type: Schema.Literal("plain_text"), text: Schema.String }),
  value: Schema.String,
  style: Schema.optional(Schema.Literal("danger")),
});

export type SlackButton = Schema.Schema.Type<typeof SlackButtonSchema>;

const SlackReplyBlockSchema = Schema.Union(
  Schema.Struct({ type: Schema.Literal("section"), text: SlackMrkdwnTextSchema }),
  Schema.Struct({ type: Schema.Literal("context"), elements: Schema.Array(SlackMrkdwnTextSchema) }),
  Schema.Struct({ type: Schema.Literal("actions"), elements: Schema.Array(SlackButtonSchema) }),
);

export type SlackReplyBlock = Schema.Schema.Type<typeof SlackReplyBlockSchema>;

export const SlackCommandResponseSchema = Schema.Struct({
  response_type: Schema.Literal("ephemeral"),
  text: Schema.String,
  blocks: Schema.Array(SlackReplyBlockSchema),
});

export const SlackEventsResponseSchema = Schema.Union(
  Schema.Struct({ challenge: Schema.String }),
  Schema.Struct({ status: Schema.Literal("ok", "duplicate", "ignored") }),
);
