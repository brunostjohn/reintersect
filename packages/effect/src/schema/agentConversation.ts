import { Schema } from "effect";
import { ConversationTypeSchema } from "./conversationType";
import { ReasoningEffort } from "./modelDetails";
import { ModelProviderSchema } from "./modelProvider";
import { Cuid2Schema } from "./validators";

export const AgentConversationPurposeSchema = Schema.Literal("chat", "execute");

export type AgentConversationPurpose = typeof AgentConversationPurposeSchema.Type;

const ECHO_ID_MAX_LENGTH = 200;

const CALL_WINDOW_BOUNDS = {
  callId: Schema.String,
  fromMs: Schema.NonNegativeInt,
  toMs: Schema.Int,
};

const ExecuteLiveCallWindowSchema = Schema.Struct({
  ...CALL_WINDOW_BOUNDS,
  echoId: Schema.NonEmptyString.pipe(Schema.maxLength(ECHO_ID_MAX_LENGTH)),
  source: Schema.optional(Schema.Literal("live")),
});

export type ExecuteLiveCallWindow = typeof ExecuteLiveCallWindowSchema.Type;

const ExecuteRecapCallWindowSchema = Schema.Struct({
  ...CALL_WINDOW_BOUNDS,
  source: Schema.Literal("recap"),
  nextStepIndex: Schema.NonNegativeInt,
});

export const ExecuteCallWindowSchema = Schema.Union(
  ExecuteLiveCallWindowSchema,
  ExecuteRecapCallWindowSchema,
).pipe(
  Schema.filter(({ fromMs, toMs }) => toMs > fromMs || "The call window must end after it starts."),
);

export type ExecuteCallWindow = typeof ExecuteCallWindowSchema.Type;

export const isLiveCallWindow = (window: ExecuteCallWindow): window is ExecuteLiveCallWindow =>
  window.source !== "recap";

export const ExecuteVoiceMemoWindowSchema = Schema.Struct({
  memoId: Cuid2Schema,
  fromMs: Schema.NonNegativeInt,
  toMs: Schema.NonNegativeInt,
}).pipe(
  Schema.filter(
    ({ fromMs, toMs }) => toMs > fromMs || "The voice memo window must end after it starts.",
  ),
);

export type ExecuteVoiceMemoWindow = typeof ExecuteVoiceMemoWindowSchema.Type;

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
  voiceMemo: Schema.optional(ExecuteVoiceMemoWindowSchema),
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
