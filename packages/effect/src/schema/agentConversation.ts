import { Schema } from "effect";
import { ConversationTypeSchema } from "./conversationType";
import { ReasoningEffort } from "./modelDetails";
import { ModelProviderSchema } from "./modelProvider";

export const AgentConversationPurposeSchema = Schema.Literal("chat", "execute");

export type AgentConversationPurpose = typeof AgentConversationPurposeSchema.Type;

const ECHO_ID_MAX_LENGTH = 200;

export const ExecuteCallWindowSchema = Schema.Struct({
  callId: Schema.String,
  echoId: Schema.NonEmptyString.pipe(Schema.maxLength(ECHO_ID_MAX_LENGTH)),
  fromMs: Schema.NonNegativeInt,
  toMs: Schema.Int,
}).pipe(
  Schema.filter(({ fromMs, toMs }) => toMs > fromMs || "The call window must end after it starts."),
);

export type ExecuteCallWindow = typeof ExecuteCallWindowSchema.Type;

export const ExecuteModelSchema = Schema.Struct({
  conversationType: ConversationTypeSchema,
  modelProvider: ModelProviderSchema,
  modelId: Schema.String,
  reasoningEffort: Schema.optional(ReasoningEffort),
});

export type ExecuteModel = typeof ExecuteModelSchema.Type;

export const ExecuteSystemEventDataSchema = Schema.Struct({
  kind: Schema.Literal("execute"),
  postId: Schema.String,
  focusReplyId: Schema.optional(Schema.String),
  note: Schema.optional(Schema.Record({ key: Schema.String, value: Schema.Unknown })),
  call: Schema.optional(ExecuteCallWindowSchema),
  model: Schema.optional(ExecuteModelSchema),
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
