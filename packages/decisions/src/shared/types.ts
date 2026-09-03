import { Schema } from "effect";

export const DecisionValidationIssueCodeSchema = Schema.Literal(
  "unknown_reference",
  "duplicate_id",
  "quote_mismatch",
  "ownership_mismatch",
  "review_trigger",
  "contributor",
  "success_criteria",
  "conversation_invariant",
  "extraction_invariant",
  "composition_invariant",
);

export const DecisionValidationPathSchema = Schema.Array(
  Schema.Union(Schema.String, Schema.Number),
);

export const DecisionValidationIssueSchema = Schema.Struct({
  code: DecisionValidationIssueCodeSchema,
  path: DecisionValidationPathSchema,
  message: Schema.String.pipe(Schema.nonEmptyString()),
});

export type DecisionValidationIssueCode = typeof DecisionValidationIssueCodeSchema.Type;
export type DecisionValidationPath = typeof DecisionValidationPathSchema.Type;
export type DecisionValidationIssue = typeof DecisionValidationIssueSchema.Type;

export interface Checked<A> {
  readonly value: A;
  readonly issues: readonly DecisionValidationIssue[];
}
