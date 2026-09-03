import type { DecisionValidationIssue } from "@reintersect/decisions";
import { Array } from "effect";

const canonicalField = (path: DecisionValidationIssue["path"]) =>
  path.length === 0
    ? "unknown"
    : Array.join(
        Array.map(path, (segment) => (typeof segment === "number" ? "*" : segment)),
        ".",
      );

export const extractionValidationAttributes = (issues: readonly DecisionValidationIssue[]) => ({
  "decision.validation.failure_count": issues.length,
  "decision.validation.failure_fields": Array.dedupe(
    Array.map(issues, (issue) => canonicalField(issue.path)),
  ),
  "decision.validation.failure_types": Array.dedupe(Array.map(issues, (issue) => issue.code)),
});

export const compositionValidationAttributes = extractionValidationAttributes;
