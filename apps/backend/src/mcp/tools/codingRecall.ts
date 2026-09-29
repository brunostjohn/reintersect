import { Schema } from "effect";

export const CodingRecallTrigger = Schema.Literal(
  "startup",
  "prompt",
  "background",
  "compact",
  "resume",
  "subagent",
);

export const CodingRecallItem = Schema.Struct({
  key: Schema.String,
  revision: Schema.String,
  kind: Schema.Literal("profile", "fact"),
  text: Schema.String,
  memoryId: Schema.optional(Schema.String),
});

export const CodingRecallResult = Schema.Struct({
  context: Schema.String,
  memoryIds: Schema.Array(Schema.String),
  items: Schema.Array(CodingRecallItem),
  invalidatedMemoryIds: Schema.Array(Schema.String),
  invalidatedProfileKeys: Schema.Array(Schema.String),
  scopeKey: Schema.String,
  status: Schema.Literal("complete", "partial"),
});

export type CodingRecallItem = typeof CodingRecallItem.Type;

export class CodingSessionScopeChanged extends Schema.TaggedError<CodingSessionScopeChanged>()(
  "CodingSessionScopeChanged",
  { message: Schema.String },
) {}
