import type { DecisionValidationPath } from "#shared/types";
import { Effect, Schema } from "effect";
import { makeDecisionValidationIssue } from "#shared/validation";
import { DecisionValidationIssueSchema } from "./types";

export class DecisionReferenceError extends Schema.TaggedError<DecisionReferenceError>()(
  "DecisionReferenceError",
  { issue: DecisionValidationIssueSchema },
) {}

interface RequireReferenceOptions {
  readonly isKnown: boolean;
  readonly path: DecisionValidationPath;
}

export const requireDecisionReference = Effect.fn("decision.requireReference")(function* (
  options: RequireReferenceOptions,
) {
  if (!options.isKnown) {
    return yield* new DecisionReferenceError({
      issue: makeDecisionValidationIssue({
        code: "unknown_reference",
        path: options.path,
        message: "Unknown reference",
      }),
    });
  }
});
