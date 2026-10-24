import { Schema } from "effect";
import { OVERLAP_RELATIONS } from "#evals/structuring/overlap/types";

export const OVERLAP_RUN_MODE = "structuring-overlap-same-topic";

export const OverlapRunRowSchema = Schema.Struct({
  pairId: Schema.String,
  outcome: Schema.Literal("judged", "gated", "failed"),
  gate: Schema.NullOr(Schema.String),
  relation: Schema.NullOr(Schema.Literal(...OVERLAP_RELATIONS)),
  confidence: Schema.NullOr(Schema.Number),
  costUsd: Schema.NullOr(Schema.Number),
  latencyMs: Schema.NullOr(Schema.Number),
  failure: Schema.NullOr(Schema.String),
});

export type OverlapRunRow = typeof OverlapRunRowSchema.Type;

export const OverlapRunIdentitySchema = Schema.Struct({
  pairsVersion: Schema.String,
  corpusVersion: Schema.String,
  promptVersion: Schema.String,
  provider: Schema.String,
  model: Schema.String,
  reasoning: Schema.String,
});

export type OverlapRunIdentity = typeof OverlapRunIdentitySchema.Type;

export const OverlapRunArtifactSchema = Schema.Struct({
  mode: Schema.Literal(OVERLAP_RUN_MODE),
  identity: OverlapRunIdentitySchema,
  rows: Schema.Array(OverlapRunRowSchema),
});
