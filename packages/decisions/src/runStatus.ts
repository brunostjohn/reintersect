import { Schema } from "effect";

export const ActiveDecisionRunStatusSchema = Schema.Literal(
  "queued",
  "gathering",
  "extracting",
  "composing",
  "publishing",
);

export const TerminalDecisionRunStatusSchema = Schema.Literal(
  "published",
  "insufficient",
  "failed",
  "superseded",
);

export const DecisionRunStatusSchema = Schema.Union(
  ActiveDecisionRunStatusSchema,
  TerminalDecisionRunStatusSchema,
);

export const DecisionRunFailureCodeSchema = Schema.Literal(
  "scheduling-failed",
  "gathering-failed",
  "conversation-too-large",
  "pipeline-version-mismatch",
  "extraction-failed",
  "insufficient-context",
  "composition-failed",
  "publication-delivery-incomplete",
);

export type ActiveDecisionRunStatus = typeof ActiveDecisionRunStatusSchema.Type;
export type TerminalDecisionRunStatus = typeof TerminalDecisionRunStatusSchema.Type;
export type DecisionRunStatus = typeof DecisionRunStatusSchema.Type;
export type DecisionRunFailureCode = typeof DecisionRunFailureCodeSchema.Type;

export const ACTIVE_DECISION_RUN_STATUSES = ActiveDecisionRunStatusSchema.literals;

export const isActiveDecisionRunStatus = Schema.is(ActiveDecisionRunStatusSchema);
export const isTerminalDecisionRunStatus = Schema.is(TerminalDecisionRunStatusSchema);
