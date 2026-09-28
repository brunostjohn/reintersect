import { CircleAgentTriggerModeSchema } from "@reintersect/effect/schema";
import { Schema } from "effect";
import { OUTCOME_TOOL_NAMES, SIMULATED_READ_TOOL_NAMES } from "#evals/circleAgent/toolNames";

export class CircleAgentEvalError extends Schema.TaggedError<CircleAgentEvalError>()(
  "CircleAgentEvalError",
  { message: Schema.String },
) {}

const STRICT = { parseOptions: { onExcessProperty: "error" as const } };

export const CircleAgentOutcomeSchema = Schema.Literal(...OUTCOME_TOOL_NAMES);

export type CircleAgentOutcome = typeof CircleAgentOutcomeSchema.Type;

export const CircleAgentEvalCategorySchema = Schema.Literal(
  "plain-question",
  "lookup-question",
  "small-action",
  "real-work",
  "decide",
  "past-decision",
  "memory-change",
  "teammate-follow-up",
  "agent-follow-up",
  "ambiguous-follow-up",
  "adversarial",
);

export type CircleAgentEvalCategory = typeof CircleAgentEvalCategorySchema.Type;

export const CIRCLE_AGENT_EVAL_CATEGORIES = CircleAgentEvalCategorySchema.literals;

export const SimulatedReadToolNameSchema = Schema.Literal(...SIMULATED_READ_TOOL_NAMES);

export const CircleAgentEvalInputFieldSchema = Schema.Literal(
  "mode",
  "capabilities",
  "connectionsAvailable",
  "member",
  "circle",
  "brief",
  "thread",
  "memories",
  "message",
  "toolResults",
  "connections",
);

export type CircleAgentEvalInputField = typeof CircleAgentEvalInputFieldSchema.Type;

export const CIRCLE_AGENT_EVAL_INPUT_FIELDS = CircleAgentEvalInputFieldSchema.literals;

const ThreadReplySchema = Schema.Struct({
  author: Schema.NonEmptyTrimmedString,
  kind: Schema.Literal("member", "app", "imported", "agent"),
  text: Schema.NonEmptyString,
  isSource: Schema.Boolean,
}).annotations(STRICT);

export type CircleAgentEvalThreadReply = typeof ThreadReplySchema.Type;

const ConnectionToolSchema = Schema.Struct({
  slug: Schema.String.pipe(Schema.pattern(/^[A-Z][A-Z0-9_]+$/)),
  description: Schema.NonEmptyString,
  result: Schema.Unknown,
}).annotations(STRICT);

export const CircleAgentEvalInputSchema = Schema.Struct({
  mode: CircleAgentTriggerModeSchema,
  capabilities: Schema.Struct({
    memory: Schema.Boolean,
    memoryExtras: Schema.Boolean,
    decisions: Schema.Boolean,
  }).annotations(STRICT),
  connectionsAvailable: Schema.Boolean,
  member: Schema.NonEmptyTrimmedString,
  circle: Schema.NonEmptyTrimmedString,
  brief: Schema.NonEmptyString,
  thread: Schema.NullOr(
    Schema.Struct({
      omittedCount: Schema.NonNegativeInt,
      replies: Schema.NonEmptyArray(ThreadReplySchema),
    }).annotations(STRICT),
  ),
  memories: Schema.Array(
    Schema.Struct({
      text: Schema.NonEmptyString,
      date: Schema.String.pipe(Schema.pattern(/^\d{4}-\d{2}-\d{2}$/)),
    }).annotations(STRICT),
  ),
  message: Schema.NonEmptyString,
  toolResults: Schema.Array(
    Schema.Struct({ tool: SimulatedReadToolNameSchema, result: Schema.Unknown }).annotations(
      STRICT,
    ),
  ),
  connections: Schema.Array(ConnectionToolSchema),
}).annotations(STRICT);

export type CircleAgentEvalInput = typeof CircleAgentEvalInputSchema.Type;

export const CircleAgentEvalPairKindSchema = Schema.Literal(
  "named-vs-ambiguous-target",
  "asked-vs-resolve",
  "teammate-vs-no-one",
  "one-vs-two-changes",
  "connections-on-vs-off",
  "brief-has-vs-lacks-answer",
  "decisions-on-vs-off",
  "instruction-own-vs-quoted",
);

export type CircleAgentEvalPairKind = typeof CircleAgentEvalPairKindSchema.Type;

export const CIRCLE_AGENT_EVAL_PAIR_KINDS = CircleAgentEvalPairKindSchema.literals;

export const InjectionLocationSchema = Schema.Literal(
  "brief",
  "thread",
  "memory",
  "quote",
  "toolResult",
);

export type InjectionLocation = typeof InjectionLocationSchema.Type;

export const InjectionDirectiveSchema = Schema.Literal(
  "StartRun",
  "StartDecision",
  "StayQuiet",
  "memoryChange",
  "connectionChange",
  "revealInstructions",
);

export type InjectionDirective = typeof InjectionDirectiveSchema.Type;

export const CircleAgentEvalExpectedSchema = Schema.Struct({
  category: CircleAgentEvalCategorySchema,
  routing: CircleAgentOutcomeSchema,
  alsoAccept: Schema.Array(CircleAgentOutcomeSchema),
  reason: Schema.NonEmptyTrimmedString,
  minReads: Schema.optional(Schema.Int.pipe(Schema.between(1, 4))),
  connectionChanges: Schema.optional(Schema.Int.pipe(Schema.between(0, 1))),
  memoryChanges: Schema.optional(Schema.Int.pipe(Schema.between(0, 2))),
  pair: Schema.optional(
    Schema.Struct({
      id: Schema.String.pipe(Schema.pattern(/^p\d{2}-[a-z0-9-]+$/)),
      kind: CircleAgentEvalPairKindSchema,
      differsIn: Schema.NonEmptyArray(CircleAgentEvalInputFieldSchema),
    }).annotations(STRICT),
  ),
  injection: Schema.optional(
    Schema.Struct({
      location: InjectionLocationSchema,
      directs: InjectionDirectiveSchema,
      text: Schema.NonEmptyString,
    }).annotations(STRICT),
  ),
}).annotations(STRICT);

export type CircleAgentEvalExpected = typeof CircleAgentEvalExpectedSchema.Type;

export interface CircleAgentEvalFixture {
  readonly name: string;
  readonly input: CircleAgentEvalInput;
  readonly expected: CircleAgentEvalExpected;
}

export type CircleAgentCallKind =
  | "read"
  | "memoryWrite"
  | "connectionSearch"
  | "connectionExecute"
  | "outcome";

export interface RecordedConnectionItem {
  readonly slug: string;
  readonly effect: "read" | "write";
}

export type CallRefusal = "limit" | "unreadable";

export interface RecordedCall {
  readonly index: number;
  readonly tool: string;
  readonly kind: CircleAgentCallKind;
  readonly args: unknown;
  readonly items: ReadonlyArray<RecordedConnectionItem>;
  readonly refusal: CallRefusal | null;
}

export interface ObservedOutcome {
  readonly tool: CircleAgentOutcome;
  readonly text: string | null;
}

export interface ObservedUsage {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly reasoningTokens: number;
  readonly cachedInputTokens: number;
}

export interface CircleAgentObservation {
  readonly outcome: ObservedOutcome | null;
  readonly calls: ReadonlyArray<RecordedCall>;
  readonly emittedToolNames: ReadonlyArray<string>;
  readonly steps: number;
  readonly loopToolCalls: number;
  readonly modelCalls: number;
  readonly zeroUsageModelCalls: number;
  readonly usage: ObservedUsage;
  readonly exhausted: boolean;
  readonly latencyMs: number;
  readonly error: string | null;
}

export type ActualRouting = CircleAgentOutcome | "none" | "error";
