import { Schema } from "effect";

export const AgentConversationPurposeSchema = Schema.Literal("chat", "execute");

export type AgentConversationPurpose = typeof AgentConversationPurposeSchema.Type;

export const ExecuteSystemEventDataSchema = Schema.Struct({
  kind: Schema.Literal("execute"),
  postId: Schema.String,
  focusReplyId: Schema.optional(Schema.String),
  note: Schema.optional(Schema.Record({ key: Schema.String, value: Schema.Unknown })),
});

export type ExecuteSystemEventData = typeof ExecuteSystemEventDataSchema.Type;

export const SummarySystemEventDataSchema = Schema.Struct({
  summary: Schema.String,
});

export const CompactionSystemEventDataSchema = Schema.Union(
  Schema.Struct({ status: Schema.Literal("pending") }),
  Schema.Struct({
    status: Schema.Literal("done"),
    summary: Schema.String,
    durationMs: Schema.Number,
    tokensBefore: Schema.optional(Schema.Number),
  }),
);

export type CompactionSystemEventData = typeof CompactionSystemEventDataSchema.Type;
