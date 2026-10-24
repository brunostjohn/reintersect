import { Schema } from "effect";
import { LINE_MAX_LENGTH, ShortTextSchema, StatusPhaseSchema } from "#contract/index";
import { ConversationKeySchema, GoldSchema, OffsetMsSchema, ScriptIdSchema } from "./primitives.ts";

export const StatusExpectationSchema = Schema.Struct({
  atMs: OffsetMsSchema,
  conversation: ConversationKeySchema,
  phase: StatusPhaseSchema,
  waitingOn: Schema.Array(ScriptIdSchema),
  line: Schema.optionalWith(ShortTextSchema.pipe(Schema.maxLength(LINE_MAX_LENGTH)), {
    exact: true,
  }),
  why: ShortTextSchema,
});

export const AgreedExpectationSchema = Schema.Struct({
  atMs: OffsetMsSchema,
  conversation: ConversationKeySchema,
  statement: ShortTextSchema,
  evidenceMessageIds: Schema.NonEmptyArray(ScriptIdSchema),
});

export const ProactiveCaseSchema = Schema.Literal(
  "reopens",
  "same_topic",
  "stuck",
  "who_knows",
  "triage",
  "call_recall",
  "follow_up",
  "overlap",
);

export const ProactiveExpectationSchema = Schema.Struct({
  atMs: OffsetMsSchema,
  conversation: ConversationKeySchema,
  case: ProactiveCaseSchema,
  speak: Schema.Boolean,
  why: ShortTextSchema,
});

export const ScriptExpectationsSchema = Schema.Struct({
  status: Schema.Array(StatusExpectationSchema),
  agreed: Schema.Array(AgreedExpectationSchema),
  proactive: Schema.Array(ProactiveExpectationSchema),
});

export const StructurerMistakeSchema = Schema.Struct({
  messageId: ScriptIdSchema,
  assignedTo: GoldSchema,
  fixedBy: Schema.Literal("recheck", "person"),
});

export type StatusExpectation = typeof StatusExpectationSchema.Type;
export type AgreedExpectation = typeof AgreedExpectationSchema.Type;
export type ProactiveCase = typeof ProactiveCaseSchema.Type;
export type ProactiveExpectation = typeof ProactiveExpectationSchema.Type;
export type ScriptExpectations = typeof ScriptExpectationsSchema.Type;
export type StructurerMistake = typeof StructurerMistakeSchema.Type;
