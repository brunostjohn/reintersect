import { Schema } from "effect";

export const CONNECT_VIEW_REACTION_NAME_LIMIT = 20;

export const ConnectViewReactionSchema = Schema.Struct({
  emoji: Schema.String.annotations({
    description:
      "A Unicode emoji, or custom:<customEmojiId> resolved through resources.customEmoji",
  }),
  count: Schema.Int.annotations({ description: "Distinct people who reacted with this emoji" }),
  names: Schema.Array(Schema.String).annotations({
    description:
      "Display names in first-reaction order, Name · Workspace for people from another workspace; at most CONNECT_VIEW_REACTION_NAME_LIMIT, so count minus their length is the remainder",
  }),
});

export type ConnectViewReaction = Schema.Schema.Type<typeof ConnectViewReactionSchema>;

export const ConnectViewTextReactionGroupSchema = Schema.Struct({
  key: Schema.String,
  anchor: Schema.Struct({
    exact: Schema.String,
    prefix: Schema.String,
    suffix: Schema.String,
    start: Schema.Int,
  }),
  reactions: Schema.Array(ConnectViewReactionSchema),
});
