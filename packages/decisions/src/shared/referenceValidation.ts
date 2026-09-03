import { Schema } from "effect";
import { DecisionValidationIssueSchema } from "./types";

export class DecisionReferenceError extends Schema.TaggedError<DecisionReferenceError>()(
  "DecisionReferenceError",
  { issue: DecisionValidationIssueSchema },
) {}
