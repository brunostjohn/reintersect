import { Schema } from "effect";
import { SMALLTALK } from "#contract/index";

export const ScriptIdSchema = Schema.String.pipe(
  Schema.pattern(/^[a-z0-9][a-z0-9._-]*$/),
  Schema.maxLength(120),
);

export const OffsetMsSchema = Schema.Int.pipe(Schema.nonNegative());

export const ConversationKeySchema = ScriptIdSchema.pipe(
  Schema.filter((key) => key !== SMALLTALK || "smalltalk is reserved for small talk"),
);

export const GoldSchema = Schema.Union(Schema.Literal(SMALLTALK), ConversationKeySchema);

export type ConversationKey = typeof ConversationKeySchema.Type;
export type Gold = typeof GoldSchema.Type;
