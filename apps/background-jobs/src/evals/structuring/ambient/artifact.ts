import { Schema } from "effect";

export const AMBIENT_RUN_MODE = "structuring-ambient-jev";

export const AmbientAnswersSchema = Schema.Struct({
  ask: Schema.Number,
  revisit: Schema.Number,
  incident: Schema.Number,
  to_agent: Schema.Number,
  handled: Schema.Number,
  social: Schema.Number,
});

export const AmbientRunRowSchema = Schema.Struct({
  windowId: Schema.String,
  outcome: Schema.Literal("answered", "failed"),
  answers: Schema.NullOr(AmbientAnswersSchema),
  reason: Schema.NullOr(Schema.String),
  inputTokens: Schema.NullOr(Schema.Number),
  latencyMs: Schema.NullOr(Schema.Number),
});

export type AmbientRunRow = typeof AmbientRunRowSchema.Type;

export const AmbientRunIdentitySchema = Schema.Struct({
  windowsVersion: Schema.String,
  corpusVersion: Schema.String,
  questionsVersion: Schema.String,
  model: Schema.String,
});

export type AmbientRunIdentity = typeof AmbientRunIdentitySchema.Type;

export const AmbientRunArtifactSchema = Schema.Struct({
  mode: Schema.Literal(AMBIENT_RUN_MODE),
  identity: AmbientRunIdentitySchema,
  rows: Schema.Array(AmbientRunRowSchema),
});
