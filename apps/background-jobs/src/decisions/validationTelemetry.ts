import type { DecisionExtractionShapeError, DecisionReferenceError } from "@reintersect/decisions";
import { Array } from "effect";

type CompositionValidationError = DecisionExtractionShapeError | DecisionReferenceError;

const canonicalField = (issue: string) =>
  (issue.split(":", 1)[0] ?? "unknown").replace(/(?:\[\d+\]|\.\d+)(?=\.|$)/gu, ".*");

const validationType = (issue: string) => {
  const field = canonicalField(issue);

  if (issue.includes("Quote does not appear verbatim")) return "quote_mismatch";
  if (issue.includes("Unknown reference")) return "unknown_reference";
  if (field.startsWith("actionItems.")) return "action_ownership";
  if (field.startsWith("reviewTriggers.")) return "review_trigger";
  if (field.includes("contributors")) return "contributor";
  if (field.includes("successCriteria")) return "success_criteria";
  if (issue.includes("IDs must be unique")) return "duplicate_id";
  if (field.startsWith("conversation.")) return "conversation";

  return "invariant";
};

export const extractionValidationAttributes = (issues: readonly string[]) => ({
  "decision.validation.failure_count": issues.length,
  "decision.validation.failure_fields": Array.dedupe(Array.map(issues, canonicalField)),
  "decision.validation.failure_types": Array.dedupe(Array.map(issues, validationType)),
});

export const compositionValidationAttributes = (error: CompositionValidationError) => {
  const issue =
    error._tag === "DecisionReferenceError"
      ? `${error.field}: Unknown reference`
      : `${error.field}: ${error.reason}`;

  return extractionValidationAttributes([issue]);
};
