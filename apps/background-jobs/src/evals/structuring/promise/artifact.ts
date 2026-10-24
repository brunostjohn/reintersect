import { Schema } from "effect";
import { PromiseAnswerSchema } from "#dmExtras/promises/prompt";
import { PROMISE_DOORS, PROMISE_SETS } from "#evals/structuring/promise/types";

export const PROMISE_RUN_MODE = "structuring-promise-run";

export const PromiseCallRecordSchema = Schema.Struct({
  call: Schema.Literal("initial", "repair"),
  pass: Schema.optionalWith(Schema.Literal("promise", "standalone"), {
    default: () => "promise" as const,
  }),
  unclear: Schema.optionalWith(Schema.Array(Schema.String), { default: () => [] }),
  provider: Schema.String,
  model: Schema.String,
  reasoning: Schema.String,
  costUsd: Schema.NullOr(Schema.Number),
  latencyMs: Schema.Number,
  promptChars: Schema.Number,
  answer: Schema.NullOr(PromiseAnswerSchema),
});

export type PromiseCallRecord = typeof PromiseCallRecordSchema.Type;

const ClosureSchema = Schema.Struct({
  alias: Schema.String,
  messageId: Schema.String,
  authorId: Schema.String,
  confidence: Schema.Number,
});

export const PromiseSettledSchema = Schema.Struct({
  promises: Schema.Array(
    Schema.Struct({
      messageId: Schema.String,
      ownerId: Schema.String,
      counterpartIds: Schema.Array(Schema.String),
      text: Schema.String,
      dueAt: Schema.NullOr(Schema.String),
      confidence: Schema.Number,
      ordinal: Schema.Number,
    }),
  ),
  revisions: Schema.Array(
    Schema.Struct({
      alias: Schema.String,
      messageId: Schema.String,
      authorId: Schema.String,
      text: Schema.String,
      dueAt: Schema.NullOr(Schema.String),
      confidence: Schema.Number,
      ordinal: Schema.Number,
    }),
  ),
  withdrawals: Schema.Array(ClosureSchema),
  releases: Schema.Array(ClosureSchema),
  ignored: Schema.Array(
    Schema.Struct({
      kind: Schema.Literal("replace", "withdraw"),
      messageId: Schema.String,
      promise: Schema.String,
      confidence: Schema.Number,
    }),
  ),
});

export type PromiseSettled = typeof PromiseSettledSchema.Type;

export const EMPTY_SETTLED: PromiseSettled = {
  promises: [],
  revisions: [],
  withdrawals: [],
  releases: [],
  ignored: [],
};

export const PromiseRunRowSchema = Schema.Struct({
  exampleId: Schema.String,
  outcome: Schema.Literal("ran", "noTargets", "failed"),
  failure: Schema.NullOr(Schema.String),
  targetIds: Schema.Array(Schema.String),
  doorFlagged: Schema.optionalWith(Schema.Array(Schema.String), { default: () => [] }),
  calls: Schema.Array(PromiseCallRecordSchema),
  settled: PromiseSettledSchema,
});

export type PromiseRunRow = typeof PromiseRunRowSchema.Type;

export const PromiseRunIdentitySchema = Schema.Struct({
  set: Schema.Literal(...PROMISE_SETS),
  examplesVersion: Schema.String,
  promptVersion: Schema.String,
  contract: Schema.String,
  minConfidence: Schema.Number,
  door: Schema.optionalWith(Schema.Literal(...PROMISE_DOORS), { default: () => "cue" as const }),
  route: Schema.Struct({
    provider: Schema.String,
    model: Schema.String,
    reasoning: Schema.String,
  }),
});

export type PromiseRunIdentity = typeof PromiseRunIdentitySchema.Type;

export const PromiseRunArtifactSchema = Schema.Struct({
  mode: Schema.Literal(PROMISE_RUN_MODE),
  identity: PromiseRunIdentitySchema,
  rows: Schema.Array(PromiseRunRowSchema),
});
